import {
  canBuy,
  canTrade,
  takesOffers,
  shoeName,
  wearLabel,
  offerLabel,
  dollars,
  type StoryShoe,
} from '@/apps/mobile/lib/market-stories';

export const marketUrl = 'https://www.wrestlingguild.com/market';
export type Stock = Pick<
  StoryShoe,
  'id' | 'brand' | 'model' | 'price_cents' | 'condition' | 'wear_state' | 'listing_type'
> & {
  sizes: number[];
  buy: boolean;
  swap: boolean;
  offers: boolean;
};

// Only accept rows from the tenant's active, unlocked market_stock view.
// Private collector rows, seller identities, and descriptions are never queried.
export function publicPair(row: Stock) {
  if (!['sell', 'trade', 'collection', 'vault'].includes(row.listing_type ?? '')) return null;
  // Published collection offers live in market_listings. Private inventory lives separately
  // in market_collector and is never a source for this projection.
  if (row.listing_type !== 'sell' && (row.buy || row.price_cents != null)) return null;
  if ((row.listing_type === 'collection' || row.listing_type === 'vault') && !row.offers) return null;
  const sizes = [...new Set((row.sizes ?? []).map(Number).filter((n) => n > 0 && Number.isFinite(n)))];
  const pair = {
    id: row.id,
    brand: row.brand === 'Other' ? '' : row.brand,
    model: row.model,
    listing_type: row.listing_type,
    price_cents: row.price_cents,
    condition: row.condition,
    wear_state: row.wear_state,
    open_to_trade: row.swap === true,
    accepts_offers: row.offers === true,
    size: sizes[0],
    available_sizes: sizes,
  };
  if (!sizes.length || (!row.buy && !row.swap && !row.offers)) return null;
  if (!!row.buy !== canBuy(pair) || (row.buy && !Number.isSafeInteger(row.price_cents))) return null;
  if (!canBuy(pair) && !canTrade(pair) && !takesOffers(pair)) return null;
  return pair;
}
export type Pair = NonNullable<ReturnType<typeof publicPair>>;
export function pairFacts(pair: Pair, shipping?: number | null) {
  const name = shoeName(pair);
  const heading = /wrestling shoes/i.test(name) ? name : name + ' wrestling shoes';
  const price = canBuy(pair) ? dollars(pair.price_cents!) : '';
  const postage =
    price && shipping != null && shipping >= 0
      ? shipping
        ? ' + ' + dollars(shipping) + ' shipping'
        : ' · Shipping included'
      : '';
  const details = 'US men’s ' + pair.available_sizes.join(', ') + ' · ' + wearLabel(pair);
  const availability = [
    price + postage,
    offerLabel(pair),
    canBuy(pair) && takesOffers(pair) && 'Offers welcome',
  ]
    .filter(Boolean)
    .join(' · ');
  return { name, heading, details, availability, url: marketUrl + '/listing/' + pair.id };
}

export function productSchema(pair: Pair, photo: string | undefined) {
  if (!canBuy(pair) || !photo?.startsWith('https://') || !pair.available_sizes.length || !pair.model)
    return null;
  const { heading, url } = pairFacts(pair);
  const wear = wearLabel(pair);
  const condition = wear.startsWith('New')
    ? 'NewCondition'
    : ['Like new', 'Good', 'Fair', 'Worn'].includes(wear)
      ? 'UsedCondition'
      : null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: heading,
    image: photo,
    url,
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'USD',
      price: (pair.price_cents! / 100).toFixed(2),
      availability: 'https://schema.org/InStock',
      ...(condition ? { itemCondition: 'https://schema.org/' + condition } : {}),
    },
  };
}
export const collections = [
  { slug: 'adidas', brand: 'adidas' },
  { slug: 'asics', brand: 'ASICS' },
  { slug: 'nike', brand: 'Nike' },
  { slug: 'nidrogen', brand: 'Nidrogen' },
  { slug: 'adidas-combat-speed', brand: 'adidas', model: 'Combat Speed' },
  { slug: 'asics-dan-gable', brand: 'ASICS', model: 'Dan Gable' },
];
export function guides(pairs: Pair[]) {
  return collections.flatMap(({ slug, brand, model }) => {
    const brandPairs = pairs.filter((p) => p.brand?.toLowerCase().trim() === brand.toLowerCase());
    const rows = brandPairs.filter(
      (p) => !model || new RegExp('(^| )' + model + '( |$)', 'i').test(p.model || ''),
    );
    const sizes = [...new Set(rows.flatMap((p) => p.available_sizes))].sort((a, b) => a - b);
    if (rows.length < 3 || sizes.length < 2 || (model && rows.length === brandPairs.length)) return [];
    return [
      {
        slug,
        name: [brand, model].filter(Boolean).join(' '),
        rows,
        sizes,
        path: '/market/shoes/' + slug,
        url: marketUrl + '/shoes/' + slug,
      },
    ];
  });
}
