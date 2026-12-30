import 'server-only';
import { cache } from 'react';
import { headers } from 'next/headers';
import { getTenantFromRequestHeaders } from '@/config/tenants';
import { marketServer } from '@/lib/market/auth';
import { storyImages, MARKET_LISTING_IMAGE_FIELDS } from './listing-images';
import { cardCover } from '@/apps/mobile/lib/market-stories';
import { collections, guides, publicPair, type Stock, type Pair } from './search-pairs';

const select = 'id,brand,model,listing_type,sizes,condition,wear_state,price_cents,buy,swap,offers';
async function stock() {
  const tenant = getTenantFromRequestHeaders(await headers());
  if (tenant?.slug !== 'guild') return;
  const db = marketServer(tenant.slug);
  const query = db
    .from('market_stock')
    .select(select)
    .eq('tenant_slug', tenant.slug)
    .in('listing_type', ['sell', 'trade', 'collection', 'vault']);
  return { db, tenant, query };
}

export const catalog = cache(async () => {
  const source = await stock();
  if (!source) return { pairs: [], groups: [] };
  // Bound the current directory. Split the sitemap before the catalog exceeds this window.
  const { data, error } = await source.query.or('swap.eq.true,buy.eq.true,offers.eq.true').order('id').limit(500);
  if (error) throw new Error('Public inventory unavailable');
  const pairs = ((data ?? []) as Stock[]).map(publicPair).filter((p): p is Pair => !!p);
  return { pairs, groups: guides(pairs) };
});

export const listingSummary = cache(async (id: string) => {
  if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(id)) return null;
  const source = await stock();
  if (!source) return null;
  const { data } = await source.query.eq('id', id).maybeSingle();
  const pair = data && publicPair(data as Stock);
  if (!pair) return null;
  const { data: listing } = await source.db
    .from('market_listings')
    .select(
      `shipping_cents,price_cents,listing_type,color_family,colorway,market_listing_images(${MARKET_LISTING_IMAGE_FIELDS})`,
    )
    .eq('tenant_slug', source.tenant.slug)
    .eq('id', id)
    .eq('status', 'active')
    .is('locked_buyer_id', null)
    .eq('listing_type', pair.listing_type)
    .maybeSingle();
  if (!listing || listing.price_cents !== pair.price_cents) return null;
  const images = storyImages(listing.market_listing_images).filter((url) => url?.startsWith('https://'));
  return { pair, shipping: listing.shipping_cents, color: { family: listing.color_family, colorway: listing.colorway }, photo: cardCover({ ...pair, story_images: images }) };
});

export async function guidePhotos(rows: Pair[]) {
  const tenant = getTenantFromRequestHeaders(await headers());
  const covers = new Map<string, string>();
  if (tenant?.slug !== 'guild') return covers;
  const db = marketServer(tenant.slug);
  for (let i = 0; i < rows.length; i += 60) {
    const batch = rows.slice(i, i + 60);
    const { data } = await db
      .from('market_listings')
      .select(`id,market_listing_images(${MARKET_LISTING_IMAGE_FIELDS})`)
      .eq('tenant_slug', tenant.slug)
      .eq('status', 'active')
      .is('locked_buyer_id', null)
      .in('listing_type', ['sell', 'trade', 'collection', 'vault'])
      .in(
        'id',
        batch.map((p) => p.id),
      )
      .limit(60);
    for (const row of data ?? []) {
      const photo = cardCover({
        id: row.id,
        price_cents: null,
        story_images: storyImages(row.market_listing_images),
      });
      if (photo?.startsWith('https://')) covers.set(row.id, photo);
    }
  }
  return covers;
}


// Only link to established, eligible guides. Limit this lookup to one known brand;
// a listing request must not scan the entire public catalog.
export async function listingGuideLinks(pair: Pair) {
  const brand = collections.find((c) => c.brand.toLowerCase() === pair.brand?.trim().toLowerCase())?.brand;
  if (!brand) return [];
  const source = await stock();
  if (!source) return [];
  const { data, error } = await source.query.ilike('brand', brand)
    .or('swap.eq.true,buy.eq.true,offers.eq.true').order('id').limit(40);
  if (error) return [];
  const rows = ((data ?? []) as Stock[]).map(publicPair).filter((p): p is Pair => !!p);
  return guides(rows).filter((g) => g.rows.some((p) => p.id === pair.id))
    .map(({ path, name }) => ({ path, name }));
}
