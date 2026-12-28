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

// In display order, with backup pairs for sold listings or removed photos.
// Use public Market photo IDs, never a position in the seller’s gallery.
const featuredPhotoIds = [
  '8b7e5c1d-5932-433a-919a-f317f4a248ef', // Adidas Combat Speed 4
  'bf55e874-63a6-4cbc-9227-2dcb8dbd689a', // Nidrogen GEN-ONE
  '0f17ab19-69d9-4c04-b243-f1ec9e3cf39b', // Nike Inflict 4
  '5f04f6e8-48f0-4819-bf89-a61f5bdfc3c8', // Asics Dan Gable Classic
  '4d147b27-536d-46f0-b1d8-2c9223f52a28', // RUDIS JB1
  'c9a20278-19f7-4eb2-aa9e-f61b2b9a9420', // Nike Freek
  '0c013942-0773-43f5-9832-6451bd6e7c31', // Spartan YIANNI
  '5a2e1cd9-ff8a-4b5d-9a35-698693327e42', // Nike TAWA SE
  '164b3125-a803-4c05-b573-341584409dd3', // Other Matbourne
  '5c202c5e-b403-4afe-931f-12e14261a995', // Dscmfrt Georgio Poullas X Scavangers
  'a339f42c-35a5-46ca-935e-66997fb1d6df', // Adidas Combat Speed 4
  '62ea63ec-46df-4a1d-b0e9-511fc1cbcb1a', // Asics Matflex 3
  '16af8bbd-5463-4faa-a86f-f26872f0350e', // Nidrogen AERO
  '8c6cd5c0-2acf-4c1b-acc0-1c2ad1194b98', // Spartan YIANNI
  'a889ff87-e23b-452f-9471-78cce0947211', // Nike Freek
  'b91b3f5e-f2e2-42d9-8274-f453e3d2fea5', // Nike Inflict 4
  '3e1a4f65-fba0-447a-9206-c8d0b25ffd24', // Adidas Combat Speed 4
  '2d32474c-4d1a-4772-85df-43867f23af40', // Cronin Handcrafted 88
];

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
    cards.push({ id: row.id, name, image, size: sizeLabel(row), label: pairLabel(row) });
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
