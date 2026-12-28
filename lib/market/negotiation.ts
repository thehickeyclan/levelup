import type { SupabaseClient } from '@supabase/supabase-js';
import type { Deal, Revision } from '@/apps/mobile/lib/negotiation';
import { offerSize } from './checkout-state';
import { listingAllowsCashOffer } from './accepts-offers';
import { chatMembers } from './listing-dm';
type Thread = {
  is_public: boolean;
  offer_id: string | null;
  participant_ids: string[];
  listing_id: string | null;
  tenant_slug: string;
};
export async function loadDeal(db: SupabaseClient, t: Thread, viewer: string): Promise<Deal | null> {
  if (
    t.is_public !== false ||
    !t.offer_id ||
    t.participant_ids?.length !== 2 ||
    !t.participant_ids.includes(viewer)
  )
    return null;
  const { data: o } = await db
    .from('market_offers')
    .select('*')
    .eq('tenant_slug', t.tenant_slug)
    .eq('id', t.offer_id)
    .maybeSingle();
  if (!o || (t.listing_id && o.listing_id !== t.listing_id)) return null;
  const shoe = async (id: string) =>
    (
      await db
        .from('market_listings')
        .select(
          'id,seller_id,brand,model,size,condition,price_cents,shipping_cents,listing_type,accepts_offers,status',
        )
        .eq('tenant_slug', t.tenant_slug)
        .eq('id', id)
        .maybeSingle()
    ).data;
  const pair = await shoe(o.listing_id);
  if (
    !pair ||
    o.buyer_id === pair.seller_id ||
    ![o.buyer_id, pair.seller_id].every((id) => t.participant_ids.includes(id))
  )
    return null;
  const live = o.status === 'pending' && Date.parse(o.expires_at) > Date.now();
  if (live) await chatMembers(db, o.buyer_id, pair.seller_id);
  const label = (p: typeof pair, size?: number | null) =>
    [p.brand, p.model, size || p.size ? '· Size ' + (size || p.size) : '', p.condition?.replace(/_/g, ' ')]
      .filter(Boolean)
      .join(' ');
  const other = o.trade_listing_id ? await shoe(o.trade_listing_id) : null;
  if (o.trade_listing_id && other?.seller_id !== o.buyer_id) return null;
  if (
    !['active', 'sold', 'traded'].includes(pair.status) ||
    (other && !['active', 'sold', 'traded'].includes(other.status))
  )
    return null;
  return {
    id: o.id,
    expires: o.expires_at,
    version: o.expires_at,
    amount: o.amount_cents ?? 0,
    ask: pair.price_cents,
    shipping: pair.shipping_cents ?? 0,
    status: o.status,
    seller: viewer === pair.seller_id,
    shoe: label(pair, offerSize(o.message)),
    trade: other ? label(other) : null,
    note: o.message,
    history: (o.revisions ?? []) as Revision[],
    counter: Array.isArray(o.revisions) && listingAllowsCashOffer(pair),
    order: o.accepted_order_id,
    swap: o.accepted_trade_id,
  };
}
