import type { SupabaseClient } from '@supabase/supabase-js';
import { listingConditionDisplay } from '@/lib/market/wear-state';
import { primaryListingImageUrl } from '@/lib/market/listing-images';
import { ACTIVE_TRADE_STATUSES } from '@/lib/market/trade-lifecycle';
import { deriveListingModeConstraints } from '@/lib/market/listing-mode-guards';

export type MyListingRow = {
  id: string;
  title: string;
  brand: string;
  model: string;
  size: number;
  condition: string;
  wear_state: string | null;
  status: string;
  listing_type: string;
  price_cents: number | null;
  shipping_cents?: number;
  open_to_trade: boolean;
  accepts_offers: boolean | null;
  primary_image_url: string | null;
  condition_label: string;
  pending_offer_count: number;
  can_delete: boolean;
  can_archive: boolean;
  can_change_mode: boolean;
  mode_blocked_reason: string | null;
  active_trade_id: string | null;
};

type ListingDb = {
  id: string;
  title: string;
  brand: string;
  model: string;
  size: number;
  condition: string;
  wear_state: string | null;
  status: string;
  listing_type: string;
  price_cents: number | null;
  shipping_cents?: number;
  open_to_trade: boolean;
  accepts_offers: boolean | null;
  locked_buyer_id: string | null;
  market_listing_images: { public_url: string; display_order: number }[] | null;
};

export async function fetchMyListings(
  supabase: SupabaseClient,
  userId: string,
  tenantSlug: string,
): Promise<{
  pairs: MyListingRow[];
  soldTraded: MyListingRow[];
  drafts: MyListingRow[];
  archived: MyListingRow[];
}> {
  const listings: ListingDb[] = [];
  const offerCounts = new Map<string, number>();
  const pendingOrderListingIds = new Set<string>();
  const tradeByListing = new Map<string, string>();
  const pageSize = 100;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await supabase
      .from('market_listings')
      .select(
        `
        id, title, brand, model, size, condition, wear_state, status, listing_type,
        price_cents,shipping_cents, open_to_trade, accepts_offers, locked_buyer_id,
        market_listing_images(public_url, clean_public_url, use_clean, display_order)
      `,
      )
      .eq('tenant_slug', tenantSlug)
      .eq('seller_id', userId)
      .in('status', ['active', 'draft', 'sold', 'traded', 'archived', 'pending_sale'])
      .order('created_at', { ascending: false })
      .order('id')
      .range(offset, offset + pageSize - 1);
    if (error) throw error;
    if (!data?.length) break;
    listings.push(...data);
    const ids = data.map((row) => row.id);
    const tradeQuery = (field: string) =>
      supabase
        .from('market_trades')
        .select('id, initiator_listing_id, receiver_listing_id')
        .in('status', [...ACTIVE_TRADE_STATUSES])
        .in(field, ids)
        .limit(pageSize);
    const [orders, outgoing, incoming] = await Promise.all([
      supabase
        .from('market_orders')
        .select('listing_id')
        .in('listing_id', ids)
        .in('status', ['pending_payment', 'paid', 'shipped'])
        .limit(1000),
      tradeQuery('initiator_listing_id'),
      tradeQuery('receiver_listing_id'),
    ]);
    if (orders.error || incoming.error || outgoing.error)
      throw orders.error || incoming.error || outgoing.error;
    for (const order of orders.data) pendingOrderListingIds.add(order.listing_id);
    for (const trade of [...incoming.data, ...outgoing.data]) {
      tradeByListing.set(trade.initiator_listing_id, trade.id);
      tradeByListing.set(trade.receiver_listing_id, trade.id);
    }
    for (let from = 0; ; from += 500) {
      const offers = await supabase
        .from('market_offers')
        .select('listing_id')
        .in('listing_id', ids)
        .eq('tenant_slug', tenantSlug)
        .eq('status', 'pending')
        .gt('expires_at', new Date().toISOString())
        .order('id')
        .range(from, from + 499);
      if (offers.error) throw offers.error;
      for (const o of offers.data) offerCounts.set(o.listing_id, (offerCounts.get(o.listing_id) ?? 0) + 1);
      if (offers.data.length < 500) break;
    }
    if (data.length < pageSize) break;
  }

  const mapped: MyListingRow[] = listings.map((l) => {
    const wear = (l.wear_state as 'bnib' | 'new_no_box' | 'used' | null) || 'used';
    const pending = offerCounts.get(l.id) ?? 0;
    const hasPendingOrder = pendingOrderListingIds.has(l.id);
    const activeTradeId = tradeByListing.get(l.id) ?? null;
    const mode = deriveListingModeConstraints({
      locked_buyer_id: l.locked_buyer_id,
      active_trade_id: activeTradeId,
      pending_offer_count: pending,
    });
    return {
      id: l.id,
      title: l.title,
      brand: l.brand,
      model: l.model,
      size: Number(l.size),
      condition: l.condition,
      wear_state: l.wear_state,
      status: l.status,
      listing_type: l.listing_type,
      price_cents: l.price_cents,
      shipping_cents: l.shipping_cents,
      open_to_trade: l.open_to_trade,
      accepts_offers: l.accepts_offers,
      primary_image_url: primaryListingImageUrl(l.market_listing_images),
      condition_label: listingConditionDisplay(wear, l.condition),
      pending_offer_count: pending,
      can_delete:
        (l.status === 'draft' || l.status === 'active' || l.status === 'archived') &&
        !hasPendingOrder &&
        mode.can_change_mode,
      can_archive: l.status === 'active' && !hasPendingOrder && mode.can_change_mode,
      can_change_mode: mode.can_change_mode && !hasPendingOrder,
      mode_blocked_reason:
        mode.blocked_reason || (hasPendingOrder ? 'An order is in progress for this pair.' : null),
      active_trade_id: mode.active_trade_id,
    };
  });

  return {
    pairs: mapped.filter((l) => l.status === 'active' || l.status === 'pending_sale'),
    soldTraded: mapped.filter((l) => l.status === 'sold' || l.status === 'traded'),
    drafts: mapped.filter((l) => l.status === 'draft'),
    archived: mapped.filter((l) => l.status === 'archived'),
  };
}
