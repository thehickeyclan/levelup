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
  MARKET_LISTING_IMAGE_FIELDS_WITH_ID,
  listingImageDisplayUrl,
  type MarketListingImageRow,
} from '@/lib/market/listing-images';

type Row = StoryShoe & { market_listing_images: MarketListingImageRow[] | null };
export type HomeShoe = { id: string; name: string; image: string; size: string; label: string };

// Campaign photography is keyed to reviewed Market photos. Keep prices, sizes,
// availability and destinations live. Never substitute a seller's next upload.
const campaign: Record<string, { image: string; name: string }> = {
  '0149c826-ff4d-4370-96cc-acbc9ac3ac2f': { image: 'cronin-combat-speed', name: 'Cronin Combat Speed' },
  '63b97a2f-ecb5-4cbf-b4dd-0b330f7e92cf': { image: 'combat-speed-4-custom', name: 'adidas Combat Speed 4 Custom' },
  'b786a64b-1fa0-474f-b132-693ce34b4861': { image: 'ex-eo-russians', name: 'ASICS EX-EO Russians' },
  'f0925a82-a142-418b-903a-6cfc89e3b360': { image: 'combat-speed-iii', name: 'adidas Combat Speed III' },
};
export const featuredPhotoIds = Object.keys(campaign);

// Only the reviewed image can represent a pair here. Sellers can still change
// the cover and photo order in Market without changing the homepage lineup.
export function homeShoes(rows: Row[], photoIds: readonly string[]): HomeShoe[] {
  const byPhoto = new Map<string, { row: Row; image: string }>();
  for (const row of rows) {
    for (const photo of row.market_listing_images ?? []) {
      if (photo.id) byPhoto.set(photo.id, { row, image: listingImageDisplayUrl(photo) });
    }
  }
  const cards: HomeShoe[] = [];
  const seen = new Set<string>();
  for (const id of photoIds) {
    const pick = byPhoto.get(id);
    if (!pick || seen.has(pick.row.id)) continue;
    const { row, image } = pick;
    if (row.status !== 'active' || !['sell', 'trade', 'collection'].includes(row.listing_type ?? ''))
      continue;
    if (row.listing_type === 'collection' && row.accepts_offers !== true) continue;
    if (!image || !(canBuy(row) || canTrade(row) || takesOffers(row))) continue;
    const name = shoeName(row.brand?.trim().toLowerCase() === 'other' ? { ...row, brand: null } : row);
    const feature = campaign[id];
    cards.push({
      id: row.id,
      name: feature?.name ?? name,
      image: feature ? '/market/featured/' + feature.image + '.webp' : image,
      size: sizeLabel(row),
      label: pairLabel(row),
    });
    seen.add(row.id);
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
        market_listing_images!inner(${MARKET_LISTING_IMAGE_FIELDS_WITH_ID})`,
      )
      .eq('tenant_slug', tenant)
      .eq('status', 'active')
      .is('locked_buyer_id', null)
      .or('listing_type.in.(sell,trade),and(listing_type.eq.collection,accepts_offers.eq.true)')
      .in('market_listing_images.id', featuredPhotoIds)
      .order('id')
      .limit(featuredPhotoIds.length)
      .order('display_order', { referencedTable: 'market_listing_images' })
      .limit(1, { referencedTable: 'market_listing_images' })
      .abortSignal(AbortSignal.timeout(1800));
    return error ? [] : homeShoes(data ?? [], featuredPhotoIds);
  } catch {
    return [];
  }
}
