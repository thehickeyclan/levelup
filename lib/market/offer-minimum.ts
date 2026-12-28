import type { SupabaseClient } from '@supabase/supabase-js';
export async function minimum(db: SupabaseClient, tenant: string, seller: string, listing: string) {
  const { data, error } = await db
    .from('market_offer_minimums')
    .select('cents')
    .eq('tenant_slug', tenant)
    .eq('seller_id', seller)
    .eq('listing_id', listing)
    .maybeSingle();
  if (error) {
    throw new Error('Could not verify offer settings.');
  }
  return { enabled: true, cents: (data?.cents as number | null) ?? null };
}
