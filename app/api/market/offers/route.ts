import {NEW_SALE_FEE_VERSION, NEW_SALE_MINIMUM_CENTS} from '@/apps/mobile/lib/market-fees';
import { proposalKey } from '@/lib/market/proposal-key';
import { newOfferNeedsQuote, quoteRequired, activeNegotiationFilter, quoteNote, displayQuoteNote, wasQuoteProposal, offerFeeVersion, nonbindingOfferNotice } from '@/apps/mobile/lib/separate-shipping';
import { sizeNote } from '@/lib/market/checkout-state';
import { inventory } from '@/lib/market/reservation';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { createNotification } from '@/lib/notifications';

import { marketOfferPostSchema } from '@/lib/market/offer-schemas';
import { listingAllowsCashOffer, listingAllowsTradeOffer } from '@/lib/market/accepts-offers';
import { findOrCreateThread } from '@/lib/guild-messaging';
import { normalizePhone, sendSms } from '@/lib/twilio';

function buyerFirstName(firstName: string | null | undefined): string {
  const n = firstName?.trim();
  return n || 'Someone';
}

/** GET — incoming offers (seller) or sent offers (buyer). POST — submit offer. */
export async function GET(req: NextRequest) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { tenant, user } = ctx;
  const supabase = createAdminClient(tenant.slug);

  const mode = req.nextUrl.searchParams.get('mode') || 'incoming';

  // listing_id and trade_listing_id both FK to market_listings — must name which.
  const listingEmbed =
    'market_listings!listing_id!inner(id, tenant_slug, seller_id, status, title, brand, model, market_listing_images(public_url, clean_public_url, use_clean, display_order))';

  if (mode === 'sent') {
    const { data, error } = await supabase
      .from('market_offers')
      .select(
        `
      id, offer_type, amount_cents, message, status, created_at, expires_at, listing_id,
      trade_listing_id, accepted_order_id, accepted_trade_id,
      ${listingEmbed}
      `,
      )
      .eq('tenant_slug', tenant.slug)
      .eq('buyer_id', user!.id)
      .eq('market_listings.tenant_slug', tenant.slug)
      .order('created_at', { ascending: false })
      .limit(50);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const offers = (data ?? []).map(o => {
      const pair = Array.isArray(o.market_listings) ? o.market_listings[0] : o.market_listings;
      return { ...o, message:wasQuoteProposal(o.status,o.message)?displayQuoteNote(o.message):o.message, quote_required:wasQuoteProposal(o.status,o.message), fee_version:offerFeeVersion(o.status,o.message,o.offer_type), market_listings: pair && (pair.seller_id === user!.id || ['active', 'sold', 'traded'].includes(pair.status)) ? o.market_listings : null };
    });
    return NextResponse.json({ offers }, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  const { data: myListings } = await supabase.from('market_listings').select('id').eq('tenant_slug', tenant.slug).eq('seller_id', user!.id);

  const listingIds = (myListings ?? []).map((l) => l.id);
  if (!listingIds.length) {
    return NextResponse.json({ offers: [], pending_count: 0 }, { headers: { 'Cache-Control': 'private, no-store' } });
  }

  const { data, error } = await supabase
    .from('market_offers')
    .select(
      `
      id, offer_type, amount_cents, message, status, created_at, expires_at, listing_id, buyer_id,
      trade_listing_id, accepted_order_id, accepted_trade_id,
      ${listingEmbed}
    `,
    )
    .eq('tenant_slug', tenant.slug)
    .in('listing_id', listingIds)
    .eq('market_listings.tenant_slug', tenant.slug)
    .eq('market_listings.seller_id', user!.id)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const offers = data ?? [];
  const pendingCount = offers.filter((o) => (o.status === 'pending'||quoteRequired(o.status,o.message)) && Date.parse(o.expires_at)>Date.now()).length;

  const buyerIds = [...new Set(offers.map((o) => o.buyer_id as string))];
  const buyerNames = new Map<string, string>();
  if (buyerIds.length) {
    const { data: buyers } = await supabase.from('users').select('id, first_name').in('id', buyerIds);
    for (const b of buyers ?? []) {
      buyerNames.set(b.id as string, buyerFirstName(b.first_name as string));
    }
  }

  const enriched = offers.map((o) => ({
    ...o,
    message:wasQuoteProposal(o.status,o.message)?displayQuoteNote(o.message):o.message,
    quote_required:wasQuoteProposal(o.status,o.message), fee_version:offerFeeVersion(o.status,o.message,o.offer_type),
    buyer_label: buyerNames.get(o.buyer_id as string) ?? 'Buyer',
  }));

  return NextResponse.json({ offers: enriched, pending_count: pendingCount }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(req: NextRequest) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase, tenant, user } = ctx;
  const admin = createAdminClient(tenant.slug);

  const rawBody = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const parsed = marketOfferPostSchema.safeParse({
    listingId: rawBody.listingId ?? rawBody.listing_id,
    offerType: rawBody.offerType ?? rawBody.offer_type,
    amountCents:
      rawBody.amountCents != null || rawBody.amount_cents != null
        ? Math.round(Number(rawBody.amountCents ?? rawBody.amount_cents))
        : undefined,
    tradeListingId: rawBody.tradeListingId ?? rawBody.trade_listing_id ?? undefined,
    message: typeof rawBody.message === 'string' ? rawBody.message.trim() : undefined,
  });

  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'Invalid request';
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const { listingId, offerType, amountCents, tradeListingId, message } = parsed.data;
  const requiresQuote = newOfferNeedsQuote(tenant.slug, offerType);

  const { data: listing } = await supabase
    .from('market_listings')
    .select(
      'id, seller_id, status, listing_type, title, brand, model, price_cents, locked_buyer_id, accepts_offers, open_to_trade',
    )
    .eq('tenant_slug', tenant.slug)
    .eq('id', listingId)
    .single();

  if (!listing || listing.status !== 'active') {
    return NextResponse.json({ error: 'Listing not available' }, { status: 404 });
  }
  if (listing.locked_buyer_id) {
    return NextResponse.json(
      { error: 'This pair is tied up in a pending trade or checkout.' },
      { status: 409 },
    );
  }
  if (listing.seller_id === user!.id) {
    return NextResponse.json({ error: 'Cannot offer on your own listing' }, { status: 403 });
  }

  if (requiresQuote) {
    const checks = await Promise.all([
      admin.from('guild_message_blocks').select('blocker_id').eq('blocker_id',user!.id).eq('blocked_id',listing.seller_id).maybeSingle(),
      admin.from('guild_message_blocks').select('blocker_id').eq('blocker_id',listing.seller_id).eq('blocked_id',user!.id).maybeSingle(),
    ]);
    if (checks.some(r=>r.error||r.data)) return NextResponse.json({error:'Private negotiation is unavailable.'},{status:403});
  }
  const cashOffer = offerType === 'cash' || offerType === 'cash_and_trade';
  const tradeOffer = offerType === 'trade' || offerType === 'cash_and_trade';

  if (cashOffer && !listingAllowsCashOffer(listing)) {
    return NextResponse.json({ error: 'This listing does not accept cash offers' }, { status: 400 });
  }
  if (tradeOffer && !listingAllowsTradeOffer(listing)) {
    return NextResponse.json({ error: 'This listing is not open to trades' }, { status: 400 });
  }

  if (offerType === 'trade' || offerType === 'cash_and_trade') {
    if (tradeListingId === listingId) {
      return NextResponse.json({ error: 'Cannot trade the same listing' }, { status: 400 });
    }
    const { data: tradeListing } = await supabase
      .from('market_listings')
      .select('id, seller_id, status, locked_buyer_id')
      .eq('tenant_slug', tenant.slug)
      .eq('id', tradeListingId!)
      .maybeSingle();
    if (
      !tradeListing ||
      tradeListing.seller_id !== user!.id ||
      tradeListing.status !== 'active' ||
      tradeListing.locked_buyer_id
    ) {
      return NextResponse.json({ error: 'Trade listing not available' }, { status: 403 });
    }
  }

  await admin
    .from('market_offers')
    .update({ status: 'expired' })
    .eq('tenant_slug', tenant.slug)
    .eq('buyer_id', user!.id)
    .eq('listing_id', listingId)
    .or(activeNegotiationFilter)
    .lt('expires_at', new Date().toISOString());
  const { data: existingPending } = await admin
    .from('market_offers')
    .select('id, status, message, amount_cents, trade_listing_id, offer_type')
    .eq('tenant_slug', tenant.slug)
    .eq('listing_id', listingId)
    .eq('buyer_id', user!.id)
    .or(activeNegotiationFilter)
    .gt('expires_at',new Date().toISOString())
    .limit(1).maybeSingle();

  if (existingPending) {
    if (quoteRequired(existingPending.status,existingPending.message)) {
      if (existingPending.offer_type !== offerType || existingPending.amount_cents !== amountCents || (existingPending.trade_listing_id ?? null) !== (tradeListingId ?? null) || displayQuoteNote(existingPending.message) !== sizeNote(rawBody.sizeUs == null ? null : Number(rawBody.sizeUs),message)) return NextResponse.json({error:"You already have a private proposal. Review it in Offers before replacing it.",offerId:existingPending.id,quoteRequired:true},{status:409});
      const threadId = await findOrCreateThread(admin, {threadType:'offer',tenantSlug:tenant.slug,participantIds:[user!.id,listing.seller_id],listingId,offerId:existingPending.id});
      return NextResponse.json({success:true,offerId:existingPending.id,threadId,quoteRequired:true,fee_version:offerFeeVersion(existingPending.status,existingPending.message,existingPending.offer_type),existing:true});
    }
    return NextResponse.json({ error: 'You already have a pending offer on this listing' }, { status: 409 });
  }

  const feeVersion = requiresQuote && offerType==='cash' ? NEW_SALE_FEE_VERSION : 'legacy-tier';
  if (feeVersion===NEW_SALE_FEE_VERSION && (amountCents??0)<NEW_SALE_MINIMUM_CENTS)
    return NextResponse.json({error:'Minimum cash sale is $25.'},{status:400});
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

  const insertAmount = offerType === 'trade' ? null : (amountCents ?? null);
  const insertTradeId = offerType === 'cash' ? null : (tradeListingId ?? null);
  const stock = await inventory(admin, listingId);
  const size = stock.length ? Number(rawBody.sizeUs ?? (stock.length === 1 ? stock[0].size : 0)) : null;
  if (stock.length && !stock.some((r) => r.size === size && r.qty > 0))
    return NextResponse.json({ error: 'Choose an available size.' }, { status: 409 });
  if (tradeOffer) {
    const offered = await inventory(admin, tradeListingId!);
    if ([stock, offered].some((rows) => rows.length && rows.reduce((n, r) => n + r.qty, 0) !== 1))
      return NextResponse.json(
        { error: 'Trade one pair at a time. List that pair separately.' },
        { status: 409 },
      );
  }
  const originalNote = sizeNote(size,message);
  const insertMessage = requiresQuote ? quoteNote(originalNote,feeVersion) : originalNote;
  if (originalNote && originalNote.length > 200)
    return NextResponse.json({ error: 'Shorten the note to leave room for the size.' }, { status: 400 });

  // Concurrent new proposals for the same buyer/listing use the same ID until
  // the prior negotiation ends. The existing PK rejects duplicate inserts.
  let id: string|undefined;
  if (requiresQuote) {
    const previous = await admin.from('market_offers').select('id').eq('tenant_slug',tenant.slug).eq('buyer_id',user!.id).eq('listing_id',listingId).in('status',['accepted','declined','expired','withdrawn']).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(1).maybeSingle();
    if (previous.error) return NextResponse.json({error:'Could not verify negotiation history. Please retry.'},{status:503});
    id=proposalKey('offer',tenant.slug,user!.id,listingId,previous.data?.id??'first');
  }
  const { data, error } = await admin
    .from('market_offers')
    .insert({
      ...(id?{id}:{}),
      tenant_slug: tenant.slug,
      listing_id: listingId,
      buyer_id: user!.id,
      offer_type: offerType,
      amount_cents: insertAmount,
      trade_listing_id: insertTradeId,
      message: insertMessage,
      status: requiresQuote ? 'countered' : 'pending',
      expires_at: expiresAt,
    })
    .select('id')
    .single();

  if (error?.code==='23505'&&requiresQuote) return NextResponse.json({error:'A proposal was saved concurrently. Retry or open Offers.'},{status:409});
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const threadId = await findOrCreateThread(admin, {
    threadType: 'offer',
    tenantSlug: tenant.slug,
    participantIds: [user!.id, listing.seller_id as string],
    listingId,
    offerId: data.id as string,
  });

  const [{ data: buyerRow }, { data: sellerRow }] = await Promise.all([
    admin.from('users').select('first_name').eq('id', user!.id).maybeSingle(),
    admin.from('users').select('phone, first_name').eq('id', listing.seller_id).maybeSingle(),
  ]);

  const buyerName = buyerFirstName(buyerRow?.first_name as string | null);
  const listingTitle = (listing.title as string) || 'listing';

  await createNotification(admin, {
    user_id: listing.seller_id,
    type: 'market_vault_offer',
    title: requiresQuote ? 'New private price proposal' : 'New offer on your listing',
    body: requiresQuote ? nonbindingOfferNotice : `${buyerName} made an offer on ${listingTitle}`,
    data: {
      listingId,
      offerId: data.id,
      listing_id: listingId,
      offer_id: data.id,
      link: '/market/offers',
    },
  });

  const sellerPhone = normalizePhone(sellerRow?.phone as string | null | undefined);
  if (sellerPhone) {
    void sendSms(sellerPhone, `New offer on your ${listingTitle} in Guild Market. Open the app to review.`, {
      admin,
      messageType: 'market_vault_offer',
      recipientId: listing.seller_id as string,
      recipientLabel: sellerRow?.first_name as string | undefined,
    });
  }

  return NextResponse.json({ success: true, offerId: data.id,threadId,quoteRequired:requiresQuote,fee_version:feeVersion }, { status: 201 });
}
