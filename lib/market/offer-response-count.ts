import type { SupabaseClient } from '@supabase/supabase-js';
import { activeNegotiation, activeNegotiationFilter } from '@/apps/mobile/lib/separate-shipping';
import { exactOfferThread, proposalHistory, type OfferThread, type ProposalMessage } from './proposal-history';

type Listing = { id: string; seller_id: string; tenant_slug: string; status: string };
type Row = { id: string; listing_id: string; tenant_slug: string; buyer_id: string; status: string; offer_type: string; message: string | null; created_at: string; expires_at: string; market_listings: Listing | Listing[] };
const listing = (row: Row) => Array.isArray(row.market_listings) ? row.market_listings[0] : row.market_listings;
const live = (row: Row, tenant: string, owner: string, now: number) => {
  const l = listing(row);
  return !!l && l.id === row.listing_id && l.tenant_slug === tenant && row.tenant_slug === tenant &&
    l.status === 'active' && row.buyer_id !== l.seller_id &&
    (row.buyer_id === owner || l.seller_id === owner) &&
    activeNegotiation(row.status, row.message) && Date.parse(row.expires_at) > now;
};

/** A negotiation is counted once, for its current response turn, not for unread
 * messages, payment tasks, or accepted/expired offers. No inference of acceptance. */
export function responseNeeded(row: Row, tenant: string, owner: string, now: number, threads: OfferThread[], messages: ProposalMessage[]): boolean | null {
  if (!live(row, tenant, owner, now)) return false;
  const l = listing(row);
  const seller = owner === l.seller_id;
  if (row.offer_type !== 'cash' && row.offer_type !== 'cash_and_trade') return seller;
  const candidates = threads.filter(t => t.offer_id === row.id);
  const thread = exactOfferThread(candidates, tenant, row.id, row.listing_id, row.buyer_id, l.seller_id);
  if (candidates.length && !thread) return null;
  const latest = thread ? proposalHistory(messages, thread.id, l.seller_id, row.buyer_id, row.created_at)[0] : undefined;
  return latest ? (seller ? Boolean(latest.repliedAt) : !latest.repliedAt) : seller;
}

export async function loadOfferResponseCount(db: SupabaseClient, tenant: string, owner: string, now = Date.now()): Promise<number | null> {
  try {
    const rows = new Map<string, Row>();
    const pageSize = 80;
    for (const field of ['market_listings.seller_id', 'buyer_id']) {
      for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await db.from('market_offers')
          .select('id,listing_id,tenant_slug,buyer_id,status,offer_type,message,created_at,expires_at,market_listings!listing_id!inner(id,seller_id,tenant_slug,status)')
          .eq('tenant_slug', tenant).eq('market_listings.tenant_slug', tenant)
          .eq(field, owner).eq('market_listings.status', 'active')
          .or(activeNegotiationFilter).gt('expires_at', new Date(now).toISOString())
          .order('id').range(offset, offset + pageSize - 1);
        if (error) return null;
        const page = (data ?? []) as unknown as Row[];
        for (const row of page) if (live(row, tenant, owner, now)) rows.set(row.id, row);
        if (page.length < pageSize) break;
      }
    }
    const values = [...rows.values()];
    let count = 0;
    for (let offset = 0; offset < values.length; offset += pageSize) {
      const batch = values.slice(offset, offset + pageSize);
      const cash = batch.filter(r => ['cash', 'cash_and_trade'].includes(r.offer_type));
      const threads: OfferThread[] = [];
      const messages: ProposalMessage[] = [];
      if (cash.length) {
        // Participant-scoped RLS client only; never return offer or message content.
        for (let start = 0; ; start += 200) {
          const { data, error } = await db.from('guild_threads').select('id,offer_id,listing_id,participant_ids,tenant_slug,is_public,thread_type')
            .eq('tenant_slug', tenant).eq('is_public', false).eq('thread_type', 'offer')
            .contains('participant_ids', [owner]).in('offer_id', cash.map(r => r.id)).order('id').range(start, start + 199);
          if (error) return null;
          threads.push(...(data ?? []) as OfferThread[]);
          if ((data ?? []).length < 200) break;
        }
        const ids = cash.flatMap(r => {
          const t = exactOfferThread(threads, tenant, r.id, r.listing_id, r.buyer_id, listing(r).seller_id);
          return t ? [t.id] : [];
        });
        if (ids.length) for (let start = 0; ; start += 200) {
          const { data, error } = await db.from('guild_messages').select('id,thread_id,sender_id,body,created_at')
            .in('thread_id', ids).order('id').range(start, start + 199);
          if (error) return null;
          messages.push(...(data ?? []) as ProposalMessage[]);
          if ((data ?? []).length < 200) break;
        }
      }
      for (const row of batch) {
        const needed = responseNeeded(row, tenant, owner, now, threads, messages);
        if (needed === null) return null;
        if (needed) count++;
      }
    }
    return count;
  } catch { return null; }
}
