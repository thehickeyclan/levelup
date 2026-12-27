import type { SupabaseClient } from '@supabase/supabase-js';
import {
  canBuy,
  canTrade,
  takesOffers,
  pairLabel,
  shoeName,
  sizeLabel,
  type StoryShoe,
} from '@/apps/mobile/lib/market-stories';
import {
  MARKET_LISTING_IMAGE_FIELDS,
  primaryListingImageUrl,
  type MarketListingImageRow,
} from '@/lib/market/listing-images';

type Row = StoryShoe & { market_listing_images: MarketListingImageRow[] | null };
export type HomeShoe = { id: string; name: string; image: string; size: string; label: string };

// Keep the homepage payload to the cover and public product details.
export function homeShoes(rows: Row[]): HomeShoe[] {
  const cards: HomeShoe[] = [];
  for (const row of rows) {
    if (row.status !== 'active' || !['sell', 'trade', 'collection'].includes(row.listing_type ?? ''))
      continue;
    if (row.listing_type === 'collection' && row.accepts_offers !== true) continue;
    const image = primaryListingImageUrl(row.market_listing_images);
    if (!image || !(canBuy(row) || canTrade(row) || takesOffers(row))) continue;
    const name = shoeName(row.brand?.trim().toLowerCase() === 'other' ? { ...row, brand: null } : row);
    cards.push({ id: row.id, name, image, size: sizeLabel(row), label: pairLabel(row) });
    if (cards.length === 10) break;
  }
  return cards;
}

export async function fetchHomeShoes(db: SupabaseClient, tenant: string): Promise<HomeShoe[]> {
  try {
    const { data, error } = await db
      .from('market_listings')
      .select(
        `id,brand,model,size,status,listing_type,price_cents,accepts_offers,open_to_trade,
        market_listing_images!inner(${MARKET_LISTING_IMAGE_FIELDS})`,
      )
      .eq('tenant_slug', tenant)
      .eq('status', 'active')
      .or('listing_type.in.(sell,trade),and(listing_type.eq.collection,accepts_offers.eq.true)')
      .order('created_at', { ascending: false })
      .order('id')
      .limit(12)
      .order('display_order', { referencedTable: 'market_listing_images' })
      .limit(1, { referencedTable: 'market_listing_images' })
      .abortSignal(AbortSignal.timeout(1800));
    return error ? [] : homeShoes(data ?? []);
  } catch {
    return [];
  }
}
