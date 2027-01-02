import 'server-only';
import { catalog } from '@/lib/market/public-catalog';
import { marketServer } from '@/lib/market/auth';
import { MARKET_LISTING_IMAGE_FIELDS_WITH_ID } from '@/lib/market/listing-images';
import { storefront, type Storefront } from './storefront';

export async function fetchStorefront(tenant: string): Promise<Storefront> {
  const empty = { brands: [], latest: [], featured: [] };
  if (tenant !== 'guild') return empty;
  try {
    const [{ pairs, groups }, { data, error }] = await Promise.all([
      catalog(),
      marketServer(tenant)
        .from('market_listings')
        .select(`id,colorway,listing_type,price_cents,market_listing_images(${MARKET_LISTING_IMAGE_FIELDS_WITH_ID})`)
        .eq('tenant_slug', tenant)
        .eq('status', 'active')
        .is('locked_buyer_id', null)
        .in('listing_type', ['sell', 'trade', 'collection', 'vault'])
        .order('last_published_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })
        .order('id')
        .limit(150),
    ]);
    if (error || !data) return empty;
    return await storefront(data, pairs, groups.map(g => g.path));
  } catch {
    // Preserve shopping and training entry points during inventory outages.
    return empty;
  }
}
