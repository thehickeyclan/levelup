import {NEW_SALE_FEE_VERSION} from '@/lib/market/fees';
import { wasQuoteProposal, offerFeeVersion, displayQuoteNote, activeNegotiationFilter } from '@/apps/mobile/lib/separate-shipping';
import { offerSize } from './checkout-state';
import type { SupabaseClient } from '@supabase/supabase-js';
import { formatSellerDisplayName } from './seller';
import { primaryListingImageUrl, type MarketListingImageRow } from './listing-images';
import { proposalHistory, exactOfferThread, type ProposalMessage, type OfferThread } from './proposal-history';
import type { Direction, Offer, Pair } from './offer-inbox';

const listingFields =
  'id, seller_id, tenant_slug, status, brand, model, size, condition, wear_state, price_cents, shipping_cents, market_listing_images(public_url, clean_public_url, use_clean, display_order)';
type Listing = Omit<Pair, 'image'> & {
  seller_id: string;
  tenant_slug: string;
  market_listing_images: MarketListingImageRow[] | null;
};
type Order = {
  id: string;
  status: string;
  tenant_slug: string;
  seller_id: string;
  buyer_id: string;
  listing_id: string;
};
type Trade = {
  id: string;
  status: string;
  tenant_slug: string;
  initiator_id: string;
  receiver_id: string;
  initiator_listing_id: string;
  receiver_listing_id: string;
};
type Row = {
  id: string;
  listing_id: string;
  buyer_id: string;
  tenant_slug: string;
  offer_type: Offer['type'];
  created_at: string;
  expires_at: string;
  postage_policy?:string|null;
  amount_cents: number | null;
  status: string;
  message: string | null;
  trade_listing_id: string | null;
  market_listings: Listing | Listing[] | null;
  market_orders: Order | Order[] | null;
  market_trades: Trade | Trade[] | null;
};
function one<T>(value: T | T[] | null): T | null {
  return Array.isArray(value) ? (value[0] ?? null) : value;
}
function pair(row: Listing): Pair {
  return {
    id: row.id,
    brand: row.brand,
    model: row.model,
    size: row.size,
    condition: row.condition,
    wear_state: row.wear_state,
    status: row.status,
    price_cents: row.price_cents,
    shipping_cents: row.shipping_cents ?? 0,
    image: primaryListingImageUrl(row.market_listing_images),
  };
}

export async function pendingOfferCount(db: SupabaseClient, tenant: string, userId: string) {
  const { count } = await db
    .from('market_offers')
    .select('id, market_listings!listing_id!inner(seller_id, tenant_slug)', { head: true, count: 'exact' })
    .eq('tenant_slug', tenant)
    .eq('market_listings.tenant_slug', tenant)
    .eq('market_listings.seller_id', userId)
    .or(activeNegotiationFilter)
    .gt('expires_at', new Date().toISOString());
  return count ?? 0;
}

// A listing filter may only narrow the current seller's inbox. Always join the
// owner and tenant in the same query, including when navigating from My Vault.
export async function fetchInbox(
  db: SupabaseClient,
  tenant: string,
  userId: string,
  direction: Direction,
  filter?: string,
  reader?: SupabaseClient
): Promise<Offer[]> {
  if (filter && !/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(filter)) return [];
  const result: Offer[] = [];
  const pageSize = 80;
  for (let start = 0; ; start += pageSize) {
    let query = db
      .from('market_offers')
      .select(
        `
      id, tenant_slug, listing_id, buyer_id, created_at, expires_at, status, offer_type, amount_cents, ${tenant==='guild'&&process.env.GUILD_MANUAL_JOURNEY==='approved'?'postage_policy,':''} message, trade_listing_id,
      market_listings!listing_id!inner(${listingFields}),
      market_orders!accepted_order_id(id,status,tenant_slug,seller_id,buyer_id,listing_id),
      market_trades!accepted_trade_id(id,status,tenant_slug,initiator_id,receiver_id,initiator_listing_id,receiver_listing_id)
    `
      )
      .eq('tenant_slug', tenant)
      .eq('market_listings.tenant_slug', tenant);
    query =
      direction === 'received' ? query.eq('market_listings.seller_id', userId) : query.eq('buyer_id', userId);
    if (filter) query = query.eq('listing_id', filter);
    const { data, error } = await query
      .order('created_at', { ascending: false })
      .order('id')
      .range(start, start + pageSize - 1);
    if (error) throw error;
    const page = (data ?? []) as unknown as Row[];
    if (!page.length) break;
    const rows = page.filter((o) => {
      const l = one<Listing>(o.market_listings);
      return (
        l &&
        l.id === o.listing_id &&
        l.tenant_slug === tenant &&
        o.tenant_slug === tenant &&
        (!filter || filter === l.id) &&
        (direction === 'received' ? l.seller_id === userId : o.buyer_id === userId)
      );
    });
    if (rows.length) {
      const ids = rows.map((o) => o.id);
      const trades = rows.flatMap((o) => (o.trade_listing_id ? [o.trade_listing_id] : []));
      const [users, pairs, threads] = await Promise.all([
        direction === 'received'
          ? db
              .from('users')
              .select('id, first_name, last_name')
              .in('id', [...new Set(rows.map((o) => o.buyer_id))])
          : null,
        trades.length
          ? db.from('market_listings').select(listingFields).eq('tenant_slug', tenant).in('id', trades)
          : null,
        db
          .from('guild_threads')
          .select('id, offer_id, listing_id, participant_ids, is_public, tenant_slug, thread_type')
          .eq('is_public', false)
          .eq('thread_type', 'offer')
          .eq('tenant_slug', tenant)
          .in('offer_id', ids),
      ]);
      if (users?.error || pairs?.error || threads.error) throw users?.error || pairs?.error || threads.error;
      const names = new Map(
        (users?.data ?? []).map((b) => [
          b.id,
          b.first_name ? formatSellerDisplayName(b.first_name, b.last_name) : 'Buyer',
        ])
      );
      const tradePairs = new Map((pairs?.data ?? []).map((t) => [t.id, t]));
      const linkedThreads = new Map<string, OfferThread>();
      for (const row of rows) {
        const thread = exactOfferThread((threads.data ?? []) as OfferThread[], tenant, row.id, row.listing_id, row.buyer_id, one<Listing>(row.market_listings)!.seller_id);
        if (thread) linkedThreads.set(row.id, thread);
      }
      const cashThreads = rows.filter(row => row.offer_type === 'cash' || (row.offer_type==='cash_and_trade'&&wasQuoteProposal(row.status,row.message))).flatMap(row => {
        const thread = linkedThreads.get(row.id); return thread ? [thread.id] : [];
      });
      // Only the signed-in participant's RLS-scoped client reads exact, validated offer threads.
      const messages: ProposalMessage[] = [];
      let proposalsUnavailable = false;
      if (reader && cashThreads.length) {
        const batchSize = 200;
        for (let offset = 0; ; offset += batchSize) {
          const {data: sample,error: messageError} = await reader.from('guild_messages')
            .select('id,thread_id,sender_id,body,created_at').in('thread_id',cashThreads)
            .order('created_at').order('id').range(offset,offset+batchSize-1);
          if (messageError) { proposalsUnavailable = true; break; }
          messages.push(...(sample ?? []) as ProposalMessage[]);
          if ((sample ?? []).length < batchSize) break;
        }
      }
      for (const row of rows) {
        const listing = one<Listing>(row.market_listings)!;
        const trade = tradePairs.get(row.trade_listing_id);
        const thread = linkedThreads.get(row.id);
        const order = one<Order>(row.market_orders);
        const deal = one<Trade>(row.market_trades);
        const publicPair = ['active', 'sold', 'traded'].includes(listing.status ?? '');
        result.push({
          id: row.id,
          direction,
          pair:
            direction === 'received' || publicPair
              ? { ...pair(listing), size: offerSize(row.message) ?? listing.size }
              : {
                  id: row.listing_id,
                  status: 'unavailable',
                  image: null,
                  shipping_cents: 0,
                  price_cents: null,
                },
          trade:
            trade &&
            trade.tenant_slug === tenant &&
            trade.seller_id === row.buyer_id &&
            (direction === 'sent' || ['active', 'sold', 'traded'].includes(trade.status))
              ? pair(trade)
              : null,
          type: row.offer_type,
          amount: row.amount_cents,
          message: wasQuoteProposal(row.status,row.message)?displayQuoteNote(row.message):row.message,
          ...(row.postage_policy==='manual-v1'&&tenant==='guild'?{manualJourney:true}:{}),
          quoteRequired:row.postage_policy==='manual-v1'||wasQuoteProposal(row.status,row.message),
          feeVersion:row.postage_policy==='manual-v1'?NEW_SALE_FEE_VERSION:offerFeeVersion(row.status,row.message,row.offer_type),
          thread: thread?.id ?? null,
          ...((row.offer_type === 'cash' || (row.offer_type==='cash_and_trade'&&wasQuoteProposal(row.status,row.message))) && thread && reader ? {
            proposals: proposalsUnavailable ? [] : proposalHistory(messages, thread.id, listing.seller_id, row.buyer_id, row.created_at),
            proposalsUnavailable,
          } : {}),
          buyer: names.get(row.buyer_id) ?? null,
          created: row.created_at,
          expires: row.expires_at,
          status: row.status,
          order:
            row.status === 'accepted' &&
            order &&
            order.tenant_slug === tenant &&
            order.listing_id === row.listing_id &&
            order.buyer_id === row.buyer_id &&
            order.seller_id === listing.seller_id
              ? { id: order.id, status: order.status }
              : null,
          deal:
            row.status === 'accepted' &&
            deal &&
            deal.tenant_slug === tenant &&
            deal.initiator_id === row.buyer_id &&
            deal.receiver_id === listing.seller_id &&
            deal.initiator_listing_id === row.trade_listing_id &&
            deal.receiver_listing_id === row.listing_id
              ? { id: deal.id, status: deal.status }
              : null,
        });
      }
    }
    if (page.length < pageSize) break;
  }
  return result;
}
