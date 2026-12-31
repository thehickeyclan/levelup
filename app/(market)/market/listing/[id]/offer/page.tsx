import { quoteRequired, activeNegotiationFilter } from '@/apps/mobile/lib/separate-shipping';
import { offerReturn } from '@/lib/market/checkout-state';
import { requestedSize } from '@/apps/mobile/lib/market-intent';
import { fetchListingSizes } from '@/lib/market/listing-sizes';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantByDomain } from '@/config/tenants';

import { listingAllowsCashOffer, listingAllowsTradeOffer } from '@/lib/market/accepts-offers';
import { listingConditionDisplay } from '@/lib/market/wear-state';
import { primaryListingImageUrl } from '@/lib/market/listing-images';
import { OfferFormClient, type OfferListingSummary } from './offer-form-client';

type ListingRow = {
  id: string;
  title: string;
  brand: string;
  model: string;
  size: number;
  condition: string;
  wear_state: string | null;
  model_year: number | null;
  status: string;
  seller_id: string;
  listing_type: string;
  price_cents: number | null;
  shipping_cents: number;
  open_to_trade: boolean;
  accepts_offers: boolean;
  colorway?: string | null;
  disclosure_tags?: string[] | null;
  market_listing_images: {
    public_url: string;
    clean_public_url?: string | null;
    use_clean?: boolean;
    display_order: number;
  }[];
};

function toSummary(row: ListingRow): OfferListingSummary {
  const wearState = (row.wear_state as 'bnib' | 'new_no_box' | 'used' | null) || 'used';
  return {
    id: row.id,
    title: row.title,
    brand: row.brand,
    model: row.model,
    size: row.size,
    modelYear: row.model_year,
    conditionLabel: listingConditionDisplay(wearState, row.condition),
    imageUrl: primaryListingImageUrl(row.market_listing_images),
    listingType: row.listing_type,
    priceCents: row.price_cents,
  };
}

export default async function ListingOfferPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ trade?: string; sent?: string; size?: string }>;
}) {
  const { id: listingId } = await params;
  const sp = await searchParams;
  const requestedTrade = sp.trade === '1';
  const preferredSize = requestedSize(sp.size);
  const headersList = await headers();
  const host = headersList.get('host') || '';
  const tenant = getTenantByDomain(host);
  if (!tenant) redirect('/404');

  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=' + encodeURIComponent(offerReturn(listingId, sp.trade, sp.size)));

  const { data: listing } = await supabase
    .from('market_listings')
    .select(
      `
      id, title, brand, model, size, condition, wear_state, model_year, status, seller_id, listing_type,
      price_cents, shipping_cents,open_to_trade, accepts_offers, colorway, disclosure_tags,
      market_listing_images(public_url, clean_public_url, use_clean, display_order)
    `
    )
    .eq('tenant_slug', tenant.slug)
    .eq('id', listingId)
    .maybeSingle();

  if (!listing || listing.status !== 'active' || listing.seller_id === user.id) {
    redirect(`/market/listing/${listingId}`);
  }

  const sizes = await fetchListingSizes(supabase, listingId);
  const listingRow = listing as ListingRow;
  const allowsCash = listingAllowsCashOffer(listingRow);
  const allowsTrade = listingAllowsTradeOffer(listingRow);

  const defaultTrade = requestedTrade || (!allowsCash && allowsTrade);
  if (defaultTrade && !allowsTrade) {
    redirect(`/market/listing/${listingId}`);
  }
  if (!defaultTrade && !allowsCash) {
    redirect(`/market/listing/${listingId}`);
  }

  const { data: myRows } = await supabase
    .from('market_listings')
    .select(
      `
      id, title, brand, model, size, condition, wear_state, model_year,
      market_listing_images(public_url, clean_public_url, use_clean, display_order)
    `
    )
    .eq('seller_id', user.id)
    .eq('status', 'active')
    .eq('tenant_slug', tenant.slug)
    .is('locked_buyer_id', null)
    .neq('id', listingId)
    .order('created_at', { ascending: false })
    .limit(50);

  const myListings = (myRows ?? []).map((row) => toSummary(row as ListingRow));

  const admin = createAdminClient(tenant.slug);

  const { data: existingOffer } = await admin
    .from('market_offers')
    .select('id, offer_type, amount_cents, status, message, created_at,expires_at')
    .eq('listing_id', listingId)
    .eq('tenant_slug', tenant.slug)
    .eq('buyer_id', user.id)
    .or('status.eq.accepted,'+activeNegotiationFilter)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const pendingOffer = existingOffer && quoteRequired(existingOffer.status,existingOffer.message) && Date.parse(existingOffer.expires_at)<=Date.now() ? null : existingOffer;
  let threadId: string | null = null;
  if (pendingOffer) {
    const { data: thread } = await admin
      .from('guild_threads')
      .select('id,participant_ids')
      .eq('tenant_slug', tenant.slug)
      .eq('thread_type', 'offer')
      .eq('is_public', false)
      .eq('offer_id', pendingOffer.id)
      .maybeSingle();
    const ids = thread?.participant_ids;
    if (Array.isArray(ids) && ids.length === 2 && ids.includes(user.id) && ids.includes(listing.seller_id)) {
      threadId = thread!.id;
    }
  }

  const justSent = sp.sent === '1';

  return (
    <OfferFormClient
      listingId={listingId}
      initialSize={preferredSize}
      listing={{
        ...toSummary(listingRow),
        shippingCents: listingRow.shipping_cents,
        sizes: sizes.filter((r) => r.quantity > 0).map((r) => r.size_us),
        soldOut: sizes.length > 0 && !sizes.some((row) => row.quantity > 0),
      }}
      myListings={myListings}
      allowsCash={allowsCash}
      allowsTrade={allowsTrade}
      defaultTrade={defaultTrade}
      currentUserId={user.id}
      justSent={justSent}
      pendingOffer={
        pendingOffer
          ? {
              id: pendingOffer.id as string,
              offer_type: pendingOffer.offer_type as string,
              amount_cents: pendingOffer.amount_cents as number | null,
              status: quoteRequired(pendingOffer.status,pendingOffer.message)?(Date.parse(pendingOffer.expires_at)>Date.now()?'quote required':'expired'):pendingOffer.status as string,
              quoteRequired:quoteRequired(pendingOffer.status,pendingOffer.message),
              thread_id: threadId,
            }
          : null
      }
    />
  );
}
