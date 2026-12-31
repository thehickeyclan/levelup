import type { SupabaseClient } from '@supabase/supabase-js';
/** Only the authenticated listing owner gets pending negotiation metadata. Admin role alone is not ownership. */
export async function privateOfferCount(db: SupabaseClient, tenant: string, listing: { id: string; sellerId: string }, viewerId: string | null | undefined): Promise<{ pending_offer_count?: number | null }> {
  if (!viewerId || viewerId !== listing.sellerId) return {};
  const result = await db.from('market_offers').select('id', { count: 'exact', head: true })
    .eq('tenant_slug', tenant).eq('listing_id', listing.id).eq('status', 'pending').gt('expires_at', new Date().toISOString());
  return { pending_offer_count: result.error ? null : result.count };
}
