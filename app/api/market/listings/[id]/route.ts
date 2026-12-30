import { encodeSellerNotes, readSellerNotes, preservedLegacyDescription, manufacturerModelFacts } from '@/apps/mobile/lib/listing-presentation';
import { listingAmountError } from '@/lib/market/fees';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient, createAdminClientIfAvailable } from '@/lib/supabase/admin';
import { requireMarketUser, optionalMarketUser } from '@/lib/market/auth';
import { getSellerProfile, sellerFallbackDisplayName } from '@/lib/market/seller';
import { fetchMarketSellerStats } from '@/lib/market/seller-reputation';
import { notifySellerDropFollowers } from '@/lib/market/notify-seller-drop';
import { detectListingFollowEvents, notifyListingFollowers } from '@/lib/market/notify-listing-followers';
import { MARKET_LISTING_IMAGE_FIELDS_WITH_ID } from '@/lib/market/listing-images';
import {
  isMissingColumnError,
  withoutColorFamily,
  withoutColumn,
  isMissingPurchasePrivateListingColumnError,
  withoutPurchasePrivateListingFields,
  hasPurchasePrivateListingFields,
} from '@/lib/market/listing-column-fallback';
import { getListingModeConstraints, isListingModeChange } from '@/lib/market/listing-mode-guards';
import { stripSellerPrivateListingFields } from '@/lib/market/listing-private-fields';
import { normalizeMarketRarity } from '@/lib/market/rarity';
import { fetchMarketBrandCatalog, resolveListingBrand } from '@/lib/market/market-brand-catalog';
import { fetchListingSizes, supportsMultiSizeInventory } from '@/lib/market/listing-sizes';
import { feedListingToCatalog } from '@/lib/market/catalog-from-listing';
import { createMarketListingActivityPost } from '@/lib/activity-feed/market-listing-post';
import { fetchCatalogListingEnrichment } from '@/lib/market/catalog-listing-enrich';
import { fetchShoeModelAbout, shoeModelHistoryNeedsRegeneration } from '@/lib/market/shoe-model-content';
import { requiredListingPhotos } from '@/lib/market/listing-photo-policy';
import type { MarketWearState } from '@/lib/market/wear-state';
import { normalizeListingAcceptsOffers, normalizeListingTypeForWrite } from '@/lib/market/accepts-offers';
import { normalizeDisclosureTags } from '@/lib/market/disclosure-tags';
import { fetchListingValueAssessment } from '@/lib/market/value-reference';
import { evaluateRepriceNudge, repriceNudgeCopy } from '@/lib/market/reprice-nudge';
import { findCatalogEntry } from '@/lib/market/shoe-id/catalog';
import { matchColorwayProfile, parseColorwayProfiles } from '@/lib/market/shoe-id/colorway-profiles';
import type { SupabaseClient } from '@supabase/supabase-js';

async function applyListingUpdate(
  supabase: SupabaseClient,
  id: string,
  updates: Record<string, unknown>,
  tenant: string,
  previous: { seller_id: string; status: string; listing_type: string },
) {
  let payload = { ...updates };
  const write = () =>
    supabase
      .from('market_listings')
      .update(payload)
      .eq('tenant_slug', tenant)
      .eq('id', id)
      .eq('seller_id', previous.seller_id)
      .eq('status', previous.status)
      .eq('listing_type', previous.listing_type)
      .is('locked_buyer_id', null)
      .select()
      .single();
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await write();
    if (!result.error) return result;
    const msg = result.error.message;
    if (isMissingColumnError(msg, 'color_family') && 'color_family' in payload) {
      payload = withoutColorFamily(payload);
      continue;
    }
    if (isMissingColumnError(msg, 'rarity') && 'rarity' in payload) {
      payload = withoutColumn(payload, 'rarity');
      continue;
    }
    if (isMissingPurchasePrivateListingColumnError(msg) && hasPurchasePrivateListingFields(payload)) {
      payload = withoutPurchasePrivateListingFields(payload);
      continue;
    }
    // Never report a display-only pair as saved if the column is unavailable.
    if (
      isMissingColumnError(msg, 'accepts_offers') &&
      payload.accepts_offers === false &&
      (payload.listing_type === 'collection' || payload.listing_type === 'sell')
    )
      return result;
    if (isMissingColumnError(msg, 'accepts_offers') && 'accepts_offers' in payload) {
      payload = withoutColumn(payload, 'accepts_offers');
      continue;
    }
    if (isMissingColumnError(msg, 'collector_notes') && 'collector_notes' in payload) {
      payload = withoutColumn(payload, 'collector_notes');
      continue;
    }
    if (isMissingColumnError(msg, 'disclosure_tags') && 'disclosure_tags' in payload) {
      payload = withoutColumn(payload, 'disclosure_tags');
      continue;
    }
    return result;
  }
  return await write();
}

async function fetchListingForDetail(
  supabase: SupabaseClient,
  tenantSlug: string,
  id: string,
): Promise<Record<string, unknown> | null> {
  const attempts: { images: string | null; ai: boolean }[] = [
    { images: MARKET_LISTING_IMAGE_FIELDS_WITH_ID, ai: true },
    { images: MARKET_LISTING_IMAGE_FIELDS_WITH_ID, ai: false },
    { images: 'id, public_url, display_order', ai: false },
    { images: null, ai: false },
  ];

  for (const attempt of attempts) {
    const embeds: string[] = [];
    if (attempt.images) embeds.push(`market_listing_images(${attempt.images})`);
    if (attempt.ai) embeds.push('market_ai_analysis(*)');
    const select = embeds.length ? `*, ${embeds.join(', ')}` : '*';

    const result = await supabase
      .from('market_listings')
      .select(select)
      .eq('tenant_slug', tenantSlug)
      .eq('id', id)
      .maybeSingle();
    if (!result.error && result.data) {
      return result.data as unknown as Record<string, unknown>;
    }
    if (result.error) {
      console.error('fetchListingForDetail:', select, result.error.message);
    }
  }

  return null;
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    // Listing pages are public; owner tools and follow state need sign-in.
    const ctx = await optionalMarketUser();
    if ('error' in ctx && ctx.error) return ctx.error;
    const { db, tenant, user } = ctx;
    const supabase = db;
    const { id } = await params;

    const listing = await fetchListingForDetail(supabase, tenant.slug, id);
    if (!listing) {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
    }

    const isOwner = user != null && listing.seller_id === user.id;
    if (!isOwner && listing.status !== 'active' && listing.status !== 'sold' && listing.status !== 'traded') {
      return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
    }

    let viewerIsAdmin = false;
    if (user) {
      const { data: viewerRow } = await supabase.from('users').select('role').eq('id', user.id).maybeSingle();
      viewerIsAdmin = viewerRow?.role === 'admin';
    }

    const sellerId = listing.seller_id as string;
    let seller;
    try {
      seller = await getSellerProfile(tenant.slug, sellerId);
    } catch (profileErr) {
      console.error('getSellerProfile:', profileErr);
      seller = {
        id: sellerId,
        displayName: sellerFallbackDisplayName(sellerId),
        role: 'unknown',
        school: null,
        photoUrl: null,
      };
    }
    const sellerStats = await fetchMarketSellerStats(supabase, sellerId);

    const { count: pendingOfferCount } = await supabase
      .from('market_offers')
      .select('id', { count: 'exact', head: true })
      .eq('listing_id', id)
      .eq('status', 'pending');

    let displayViews = (listing.views_count as number) ?? 0;
    if (listing.status === 'active' && !isOwner && listing.listing_type !== 'collection') {
      displayViews += 1;
      await supabase.from('market_listings').update({ views_count: displayViews }).eq('id', id);
    }

    const aiAssisted = Boolean((listing.market_ai_analysis as { analyzed_at?: string } | null)?.analyzed_at);

    const { count: followerCount } = await supabase
      .from('market_listing_follows')
      .select('id', { count: 'exact', head: true })
      .eq('listing_id', id);

    let following = false;
    if (!isOwner && user) {
      const { data: followRow } = await supabase
        .from('market_listing_follows')
        .select('id')
        .eq('listing_id', id)
        .eq('follower_id', user?.id ?? '00000000-0000-0000-0000-000000000000')
        .maybeSingle();
      following = Boolean(followRow);
    }

    let modeConstraints = null;
    if (isOwner) {
      try {
        const admin = createAdminClientIfAvailable(tenant.slug);
        if (admin) {
          modeConstraints = await getListingModeConstraints(admin, id);
        }
      } catch (modeErr) {
        console.error('getListingModeConstraints:', modeErr);
      }
    }

    const wearState = (listing.wear_state as MarketWearState) || 'used';
    const sizes = supportsMultiSizeInventory(wearState) ? await fetchListingSizes(supabase, id) : [];

    const brand = String(listing.brand ?? '').trim();
    const model = String(listing.model ?? '').trim();
    const notes = readSellerNotes(listing.description, isOwner);
    const publicListing = isOwner
      ? { ...listing, views_count: displayViews, ai_assisted: aiAssisted }
      : {
          ...stripSellerPrivateListingFields(listing),
          views_count: displayViews,
        };

    const shoeAbout =
      brand && model.length >= 2
        ? await fetchShoeModelAbout(supabase, brand, model, (listing.model_year as number | null) ?? null)
        : null;

    const shoeHistoryStale =
      brand && model.length >= 2 ? await shoeModelHistoryNeedsRegeneration(supabase, brand, model) : false;

    const catalogEnrichment =
      brand && model.length >= 2
        ? await fetchCatalogListingEnrichment(
            supabase,
            brand,
            model,
            (listing.colorway as string | null) ?? null,
          )
        : null;

    // Seller-only (Matt, 18 Nov): the value reference and evidence are
    // pricing guidance for the pair's owner, never public content — buyers
    // and visitors see the listing without a platform-stamped number.
    const valueAssessment = isOwner
      ? await fetchListingValueAssessment(createAdminClientIfAvailable(tenant.slug) ?? supabase, {
          brand,
          model,
          colorway: (listing.colorway as string | null) ?? null,
          wear_state: wearState,
          condition: (listing.condition as string | null) ?? null,
          disclosure_tags: (listing.disclosure_tags as string[] | null) ?? null,
          excludeListingId: id,
        })
      : { reference: null, evidence: null };
    const valueReference = valueAssessment.reference;

    // The seller sees what the weekly nudge would tell them, live — same
    // gates, so a banner here is never a surprise notification later.
    let repriceHint: { ratio: number; message: string } | null = null;
    if (
      isOwner &&
      listing.status === 'active' &&
      listing.listing_type === 'sell' &&
      ((listing.price_cents as number | null) ?? 0) > 0 &&
      valueReference
    ) {
      try {
        const entry = await findCatalogEntry(
          createAdminClientIfAvailable(tenant.slug) ?? supabase,
          brand,
          model,
        );
        const profiles = entry ? parseColorwayProfiles(entry.colorway_profiles) : [];
        const verdict = evaluateRepriceNudge({
          priceCents: listing.price_cents as number,
          reference: valueReference,
          catalogMatched: entry != null,
          profiles,
          matchedProfile: matchColorwayProfile(profiles, (listing.colorway as string | null) ?? null),
        });
        if (verdict.fire) {
          const title =
            (listing.title as string | null)?.trim() ||
            [brand, model].filter(Boolean).join(' ') ||
            'This listing';
          repriceHint = {
            ratio: Number(verdict.ratio.toFixed(2)),
            message: repriceNudgeCopy(title, listing.price_cents as number, verdict).body,
          };
        }
      } catch (e) {
        console.error('reprice hint:', e);
      }
    }

    return NextResponse.json({
      listing: {
        ...publicListing,
        ...notes,
        description: notes.seller_notes ?? (isOwner ? notes.legacy_description ?? notes.seller_notes_review ?? null : null),
        model_facts: shoeAbout?.verified_facts?.length ? shoeAbout.verified_facts : manufacturerModelFacts(brand, model),
        reserved: Boolean(listing.locked_buyer_id),
        reservedForViewer: !!user && user.id === listing.locked_buyer_id,
        locked_buyer_id: undefined,
        locked_at: undefined,
      },
      sizes,
      seller: { ...seller, school: seller.school },
      sellerStats,
      shoe_about: shoeAbout,
      shoe_history_stale: shoeHistoryStale,
      colorway_aliases: catalogEnrichment?.colorway_aliases ?? [],
      value_reference: valueReference,
      value_evidence: valueAssessment.evidence,
      reprice_hint: repriceHint,
      pending_offer_count: pendingOfferCount ?? 0,
      following,
      follower_count: followerCount ?? 0,
      viewer: {
        id: user?.id ?? null,
        authenticated: user != null,
        isSeller: isOwner,
        isAdmin: viewerIsAdmin,
        can_change_mode: modeConstraints?.can_change_mode ?? true,
        mode_blocked_reason: modeConstraints?.blocked_reason ?? null,
        active_trade_id: modeConstraints?.active_trade_id ?? null,
      },
    }, {headers: {"Cache-Control":"private, no-store"}});
  } catch (err) {
    console.error('GET listing:', err);
    return NextResponse.json({ error: 'Could not load listing' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase, tenant, user, role } = ctx;
  const admin = createAdminClient(tenant.slug);
  const { id } = await params;

  let existingResult = await supabase
    .from('market_listings')
    .select(
      'seller_id, locked_buyer_id, status, listing_type, title, brand, model, description, price_cents, wear_state, open_to_trade, open_to_boot, rarity, accepts_offers',
    )
    .eq('tenant_slug', tenant.slug)
    .eq('id', id)
    .single();

  if (existingResult.error && isMissingColumnError(existingResult.error.message, 'accepts_offers')) {
    existingResult = await supabase
      .from('market_listings')
      .select(
        'seller_id, locked_buyer_id, status, listing_type, title, brand, model, description, price_cents, wear_state, open_to_trade, open_to_boot, rarity',
      )
      .eq('tenant_slug', tenant.slug)
      .eq('id', id)
      .single();
  }

  const existing = existingResult.data;

  if (!existing || existing.seller_id !== user!.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (existing.locked_buyer_id || ['sold', 'traded'].includes(existing.status))
    return NextResponse.json({ error: 'This pair is reserved or sold.' }, { status: 409 });
  const allowed = [
    'title',
    'brand',
    'model',
    'size',
    'condition',
    'condition_source',
    'price_cents',
    'shipping_cents',
    'listing_type',
    'open_to_trade',
    'open_to_boot',
    'accepts_offers',
    'description',
    'collector_notes',
    'weight_class',
    'model_year',
    'wear_state',
    'status',
    'colorway',
    'color_family',
    'rarity',
    'purchase_source',
    'purchase_price_cents',
    'purchased_at',
    'disclosure_tags',
  ];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (body[key] !== undefined) updates[key] = body[key];
  }

  const priorNotes = readSellerNotes(existing.description, true);
  if (body.seller_notes !== undefined) {
    // Legacy original remains untouched until a durable private archive is approved.
    if (priorNotes.description_provenance === 'legacy' && existing.status !== 'draft')
      return NextResponse.json({error:'Original description needs a separate review before replacing it.'}, {status:409});
    try { updates.description = encodeSellerNotes(body.seller_notes); }
    catch (e) { return NextResponse.json({error: (e as Error).message}, {status:400}); }
  } else if ('description' in updates) {
    // Legacy clients must not overwrite an attested note or relabel mixed text.
    if (priorNotes.description_provenance === 'seller') {
      if (updates.description !== priorNotes.seller_notes && updates.description !== existing.description)
        return NextResponse.json({error:'Edit seller notes using the updated listing screen.'}, {status:409});
      delete updates.description;
    } else if (priorNotes.description_provenance === 'legacy' && existing.status !== 'draft') {
      if (!preservedLegacyDescription(existing.description, updates.description))
        return NextResponse.json({error:'Original description needs a separate review before replacing it.'}, {status:409});
      delete updates.description;
    } else if (typeof updates.description === 'string' && updates.description.startsWith('[[guild-seller-notes:v1]]')) {
      return NextResponse.json({error:'Use the seller notes field.'}, {status:400});
    }
  }

  if (typeof updates.collector_notes === 'string') {
    updates.collector_notes = updates.collector_notes.trim() || null;
  }

  if ('disclosure_tags' in updates) {
    const normalized = normalizeDisclosureTags(updates.disclosure_tags);
    if (normalized === undefined) delete updates.disclosure_tags;
    else updates.disclosure_tags = normalized;
  }

  if ('rarity' in updates && role !== 'admin') {
    const prev = normalizeMarketRarity(existing.rarity as string | null);
    const next = normalizeMarketRarity(updates.rarity as string | null);
    if (prev && next !== prev) {
      delete updates.rarity;
    }
  }

  if (typeof updates.brand === 'string') {
    const catalog = await fetchMarketBrandCatalog(admin, tenant.slug);
    updates.brand = resolveListingBrand(updates.brand, catalog);
  }

  if (typeof updates.listing_type === 'string') {
    updates.listing_type = normalizeListingTypeForWrite(updates.listing_type);
  }

  const prevType = normalizeListingTypeForWrite(existing.listing_type as string);
  const nextType = normalizeListingTypeForWrite((updates.listing_type ?? prevType) as string);
  const prevPrice = existing.price_cents as number | null | undefined;
  const nextPrice = (updates.price_cents !== undefined ? updates.price_cents : prevPrice) as number | null;

  const amountError = listingAmountError(
    (updates.status ?? existing.status) === 'active' && nextType === 'sell' ? nextPrice : null,
    updates.shipping_cents,
  );
  if (amountError) return NextResponse.json({ error: amountError }, { status: 400 });

  if (updates.accepts_offers !== undefined || nextType !== prevType || updates.price_cents !== undefined) {
    // Type change without an explicit flag → use sell/collection defaults (on).
    // Same type → preserve existing opt-out / opt-in.
    const acceptsOffersInput =
      updates.accepts_offers !== undefined
        ? Boolean(updates.accepts_offers)
        : nextType !== prevType
          ? undefined
          : (existing.accepts_offers as boolean | null | undefined);
    updates.accepts_offers = normalizeListingAcceptsOffers(nextType, nextPrice, acceptsOffersInput);
  }

  const requiredPhotos = requiredListingPhotos(
    { ...existing, listing_type: prevType },
    { ...existing, ...updates, listing_type: nextType, price_cents: nextPrice ?? null },
  );
  if (requiredPhotos > 0) {
    const { count } = await supabase
      .from('market_listing_images')
      .select('id', { count: 'exact', head: true })
      .eq('listing_id', id);
    if (requiredPhotos === 3 && (count ?? 0) < 3)
      return NextResponse.json(
        {
          error:
            'Add three photos before taking offers, selling or trading. Show both shoes, the soles and the size tag.',
        },
        { status: 400 },
      );
    if (!count || count < 1) {
      return NextResponse.json({ error: 'Add at least one photo before publishing.' }, { status: 400 });
    }
  }

  if (isListingModeChange(updates, existing.listing_type as string)) {
    const constraints = await getListingModeConstraints(admin, id);
    if (!constraints.can_change_mode) {
      return NextResponse.json(
        {
          error: constraints.blocked_reason ?? 'Cannot change listing mode right now.',
          active_trade_id: constraints.active_trade_id,
        },
        { status: 409 },
      );
    }
  }

  const { data, error } = await applyListingUpdate(supabase, id, updates, tenant.slug, existing);
  if (error?.code === 'PGRST116') {
    return NextResponse.json(
      { error: 'Listing changed. Check My Vault before trying again.' },
      { status: 409 },
    );
  }

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const nextWear = (updates.wear_state ?? existing.wear_state) as string;
  if (nextWear === 'used' && existing.wear_state !== 'used') {
    await admin.from('market_listing_sizes').delete().eq('listing_id', id);
  }

  const prevStatus = existing.status as string;
  const nextStatus = (updates.status ?? prevStatus) as string;

  const listingMeta = {
    id: data.id as string,
    seller_id: existing.seller_id as string,
    title: data.title as string,
    brand: data.brand as string,
    model: data.model as string,
  };

  // Draft edits must never send a drop or a listing change alert.
  const followEvents =
    prevStatus === 'draft' || nextStatus === 'draft'
      ? []
      : detectListingFollowEvents(
          { listing_type: prevType, status: prevStatus, price_cents: prevPrice },
          { listing_type: nextType, status: nextStatus, price_cents: nextPrice },
        );
  for (const event of followEvents) {
    void notifyListingFollowers(tenant.slug, listingMeta, event);
  }

  if (
    prevStatus === 'active' &&
    nextStatus === 'active' &&
    prevType === 'collection' &&
    updates.listing_type === 'sell' &&
    data
  ) {
    void notifySellerDropFollowers(tenant.slug, existing.seller_id as string, {
      id: data.id as string,
      title: data.title as string,
      brand: data.brand as string,
      model: data.model as string,
      listing_type: nextType,
    });
  }

  if (prevStatus !== 'active' && nextStatus === 'active') {
    void feedListingToCatalog(admin, id).catch((err) => {
      console.error('feedListingToCatalog:', err);
    });
    if (['collection', 'sell', 'trade'].includes(nextType)) {
      void createMarketListingActivityPost(admin, id);
    }
  }

  const savedNotes = readSellerNotes(data.description, true);
  return NextResponse.json({ listing: {...data, ...savedNotes,
    description: savedNotes.seller_notes ?? savedNotes.legacy_description ?? savedNotes.seller_notes_review ?? null} });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase, tenant, user } = ctx;
  const admin = createAdminClient(tenant.slug);
  const { id } = await params;

  const { data: listing } = await supabase
    .from('market_listings')
    .select('seller_id, status')
    .eq('id', id)
    .single();

  if (!listing || listing.seller_id !== user!.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { count: pendingOfferCount } = await admin
    .from('market_offers')
    .select('id', { count: 'exact', head: true })
    .eq('listing_id', id)
    .eq('status', 'pending');

  if (pendingOfferCount && pendingOfferCount > 0) {
    return NextResponse.json(
      { error: 'Resolve pending offers before deleting this listing.' },
      { status: 409 },
    );
  }

  const { count: openOrderCount } = await admin
    .from('market_orders')
    .select('id', { count: 'exact', head: true })
    .eq('listing_id', id)
    .in('status', ['pending_payment', 'paid', 'shipped']);

  if (openOrderCount && openOrderCount > 0) {
    return NextResponse.json(
      { error: 'This listing has an order in progress and cannot be deleted.' },
      { status: 409 },
    );
  }

  const { data: images } = await admin
    .from('market_listing_images')
    .select('storage_path, clean_storage_path')
    .eq('listing_id', id);

  const paths: string[] = [];
  for (const img of images ?? []) {
    if (img.storage_path) paths.push(img.storage_path as string);
    if (img.clean_storage_path) paths.push(img.clean_storage_path as string);
  }
  if (paths.length) {
    await admin.storage.from('market-listing-photos').remove(paths);
  }

  const { data: deleted, error } = await admin.from('market_listings').delete().eq('id', id).select('id');

  if (error) {
    console.error('market listing DELETE:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!deleted?.length) {
    return NextResponse.json({ error: 'Could not delete listing' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
