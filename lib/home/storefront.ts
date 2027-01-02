import { pairLabel, shoeName } from '@/apps/mobile/lib/market-stories';
import { displayCover } from '@/lib/market/display-cover';
import { primaryListingImageUrl, type MarketListingImageRow } from '@/lib/market/listing-images';
import type { Pair } from '@/lib/market/search-pairs';
import type { HomeShoe } from './home-shoes';

// Reuse the reviewed photo selections from #86 on Home only. Never substitute
// a new upload or assume the color is unchanged when a listing is edited.
const picks = [
  {
    id: 'e1429bdc-5293-4893-861c-2c1ebf63ea04', photo: '1782179445593-0.jpg',
    color: 'Teal / Light Blue Mesh / Pink-Red Stripes / Yellow Laces / Red Collar',
    label: 'Adidas Combat Speed', detail: 'Teal · Yellow laces',
  },
  {
    id: '55fd68ca-0708-411f-b860-c7da17c2dc58', photo: '1781897495757.jpg',
    color: 'Pink', label: 'Cronin Combat Speed', detail: 'Pink',
  },
  {
    id: '74ae171f-1c5c-4804-ad4d-a869d2031f03', photo: '1782177932399-5.jpg',
    color: 'Russian Original — Royal Blue / Red / White', label: 'ASICS EX-EO', detail: 'Royal blue · Red stripes',
  },
];


type Row = {
  id: string;
  colorway: string | null;
  listing_type: string;
  price_cents: number | null;
  market_listing_images: MarketListingImageRow[] | null;
};
export type Storefront = {
  brands: { brand: string; href: string; image: string }[];
  featured: HomeShoe[];
  latest: HomeShoe[];
};

// Rows arrive in the same publication order as Market. Only display pairs
// independently present in the public stock projection with matching terms.
export async function storefront(rows: Row[], stock: Pair[], paths: string[]): Promise<Storefront> {
  const byId = new Map(stock.map(pair => [pair.id, pair]));
  const cards = (await Promise.all(rows.map(async row => {
    const pair = byId.get(row.id);
    if (!pair || pair.listing_type !== row.listing_type || pair.price_cents !== row.price_cents) return;
    const primary = primaryListingImageUrl(row.market_listing_images);
    if (!primary?.startsWith('https://')) return;
    const cover = await displayCover('guild', row.id, row.market_listing_images);
    const pick = picks.find(p => p.id === row.id && !cover && pair.listing_type === 'collection'
      && pair.accepts_offers && row.colorway === p.color && primary.endsWith('/' + p.id + '/' + p.photo)
      && p.label.toLowerCase().startsWith(pair.brand?.trim().toLowerCase() + ' ')
      && pair.model?.toLowerCase().startsWith(p.label.slice(p.label.indexOf(' ') + 1).toLowerCase()));
    const shoe: HomeShoe = {
      id: pair.id, image: cover || primary, name: shoeName(pair),
      size: 'US M ' + pair.available_sizes.join(', '), label: pairLabel(pair),
    };
    return { shoe, pick, brand: pair.brand?.trim().toLowerCase() };
  }))).filter(card => card !== undefined);
  const latest = cards.slice(0, 4).map(c => c.shoe);
  const featured = picks.flatMap(pick => {
    const card = cards.find(c => c.pick === pick);
    if (!card || latest.some(shoe => shoe.id === card.shoe.id)) return [];
    return [{ ...card.shoe, name: pick.label, size: pick.detail }];
  });
  const brands = ['Adidas', 'ASICS', 'ONEV', 'Cronin', 'Nike', 'Nidrogen'].flatMap(brand => {
    const key = brand.toLowerCase();
    const card = cards.find(c => c.brand === key);
    if (!card) return [];
    const path = '/market/shoes/' + key;
    const href = paths.includes(path) ? path : '/market?brand=' + encodeURIComponent(brand);
    return [{ brand, href, image: card.shoe.image }];
  });
  return { brands, latest, featured };
}
