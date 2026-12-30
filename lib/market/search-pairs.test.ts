import { it, expect } from 'vitest';
import { publicPair, productSchema, guides, pairFacts, listingSearchFacts, type Stock } from './search-pairs';

const row: Stock = {
  id: 'shoe',
  brand: 'Adidas',
  model: 'Combat Speed 3',
  sizes: [11],
  condition: 'good',
  listing_type: 'sell',
  price_cents: 22500,
  buy: true,
  swap: false,
  offers: true,
};
const image = 'https://example.com/shoe.jpg';
it('only describes a priced, in-stock public sale and uses the pair price, not postage', () => {
  const pair = publicPair(row)!;
  expect(productSchema(pair, image)?.offers).toMatchObject({
    price: '225.00',
    priceCurrency: 'USD',
    itemCondition: 'https://schema.org/UsedCondition',
  });
  expect(pairFacts(pair, 1000).availability).toContain('$225 + $10 shipping');
  expect(productSchema(pair, undefined)).toBeNull();
  expect(productSchema(publicPair({ ...row, wear_state: 'bnib' })!, image)?.offers.itemCondition).toMatch(
    /NewCondition$/,
  );
  for (const changes of [
    { sizes: [] },
    { listing_type: 'private', buy: false, price_cents: null },
    { listing_type: 'collection', buy: false, price_cents: null, offers: false },
    { sizes: [0] },
    { listing_type: 'collection' },
    { listing_type: 'vault' },
    { price_cents: 0 },
    { price_cents: null },
    { buy: false },
  ]) {
    expect(publicPair({ ...row, ...changes })).toBeNull();
  }
});
it('keeps trading and offer listings crawlable without a false price', () => {
  for (const listing_type of ['sell', 'trade', 'collection', 'vault']) {
    const pair = publicPair({
      ...row,
      listing_type,
      price_cents: null,
      buy: false,
      swap: listing_type === 'trade',
    })!;
    expect(pairFacts(pair, 1000).availability).not.toContain('$');
    expect(productSchema(pair, image)).toBeNull();
  }
});
it('does not publish thin guides, duplicate model pages or contact details', () => {
  const pairs = [9, 10, 11].map((size) => publicPair({ ...row, id: String(size), sizes: [size] })!);
  expect(guides(pairs.slice(0, 2))).toEqual([]);
  expect(guides(pairs).map((g) => g.slug)).toEqual(['adidas']);
  expect(
    guides([...pairs, publicPair({ ...row, id: 'more', model: 'Adistar' })!]).map((g) => g.slug),
  ).toEqual(['adidas', 'adidas-combat-speed']);
  expect(pairFacts({ ...pairs[0], model: '@private' }).heading).not.toContain('@');
});


it('renders actual offer-only color and size in search and social facts without price claims', () => {
  const cronin = publicPair({ ...row, brand: 'Cronin', model: 'Combat Speed', sizes: [9],
    condition: 'new', wear_state: 'bnib', listing_type: 'collection', price_cents: null, buy: false })!;
  const pink = listingSearchFacts(cronin, 0, { family: 'pink', colorway: 'Pink' });
  expect(pink.title).toBe('Cronin Combat Speed Pink wrestling shoes · Men’s 9 | Guild Market');
  expect(pink.description).toContain('New in box');
  expect(pink.description).toContain('Open to offers');
  expect(pink.imageAlt).toContain('US men’s 9');
  expect(productSchema(cronin, image)).toBeNull();
  const asics = publicPair({ ...row, brand: 'Asics', model: 'Ex-Eo', sizes: [10],
    listing_type: 'collection', price_cents: null, buy: false })!;
  const blue = listingSearchFacts(asics, 0, { family: 'blue', colorway: 'Russian Original — Royal Blue / Red / White' });
  expect(blue.title).toBe('ASICS EX-EO Russians Blue wrestling shoes · Men’s 10 | Guild Market');
  expect(blue.description).toContain('Royal Blue / Red / White');
  expect(blue.description).not.toContain('$');
  expect(productSchema(asics, image)).toBeNull();
});

it('does not expose arbitrary seller colorway text or invent variants', () => {
  const pair = publicPair(row)!;
  const unsafe = listingSearchFacts(pair, 1000, { family: 'black', colorway: 'Black / contact @private' });
  expect(unsafe.description).not.toContain('@private');
  expect(unsafe.title).toContain('Black');
  expect(unsafe.title).not.toContain('Russians');
  expect(listingSearchFacts(pair, null, { colorway: 'Russian Original — Blue' }).title).not.toContain('Russians');
  expect(listingSearchFacts(pair, null, { colorway: 'non-product text' }).description).not.toContain('non-product');
  const unnamed = publicPair({ ...row, brand: '', model: '' })!;
  expect(listingSearchFacts(unnamed).heading).toBe('wrestling shoes');
});
