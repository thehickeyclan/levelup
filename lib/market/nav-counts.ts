import { loadOfferResponseCount } from './offer-response-count';
import type { SupabaseClient } from '@supabase/supabase-js';

export type MarketNavCounts = { offers: number | null; inbox: number | null; vault: number | null; saved: number | null };
export const unknownMarketCounts: MarketNavCounts = { offers: null, inbox: null, vault: null, saved: null };
export const viewCount = (result: { count: number | null; error: unknown }) =>
  !result.error && Number.isSafeInteger(result.count) && result.count! >= 0 ? result.count : null;
export const combineCounts = (a: number | null, b: number | null) => a === null || b === null ? null : a + b;
export function badgeText(count: number | null) { return count == null ? '—' : String(count); }
export const MARKET_COUNT_TYPES = ['listing_dm', 'listing_qa', 'offer', 'trade', 'order', 'dispute'];

/** Explicit owner/tenant scope even under broad public or admin RLS. Counts only, never message contents. */
export async function loadMarketNavCounts(db: SupabaseClient, privateDb: SupabaseClient, tenant: string, owner: string, role: string | null): Promise<MarketNavCounts> {
  let inbox = db.from('guild_messages').select('id,guild_threads!inner(id)', { count: 'exact', head: true })
    .eq('guild_threads.tenant_slug', tenant).contains('guild_threads.participant_ids', [owner])
    .neq('sender_id', owner).filter('read_by', 'not.cs', `{${owner}}`)
    .in('guild_threads.thread_type', role === 'coach' ? ['listing_dm'] : MARKET_COUNT_TYPES);
  if (role === 'coach') inbox = inbox.eq('guild_threads.is_public', false).is('guild_threads.offer_id', null).not('guild_threads.listing_id', 'is', null);
  const [messages, listings, privatePairs, saved, offers] = await Promise.all([
    inbox,
    db.from('market_listings').select('id', { count: 'exact', head: true }).eq('tenant_slug', tenant).eq('seller_id', owner).in('status', ['active', 'pending_sale']),
    privateDb.from('market_collector').select('id', { count: 'exact', head: true }).eq('tenant_slug', tenant).eq('owner_id', owner).eq('kind', 'private'),
    db.from('market_listing_follows').select('id,market_listings!inner(id)', { count: 'exact', head: true }).eq('follower_id', owner).eq('market_listings.tenant_slug', tenant).in('market_listings.status', ['active', 'sold', 'traded']),
    loadOfferResponseCount(db, tenant, owner),
  ]);
  return { offers, inbox: viewCount(messages), vault: combineCounts(viewCount(listings), viewCount(privatePairs)), saved: viewCount(saved) };
}
