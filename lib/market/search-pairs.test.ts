import { it, expect } from 'vitest';
import { publicPair, productSchema, guides, pairFacts, type Stock } from './search-pairs';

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
  expect(pairFacts(pair).availability).toContain('$225');
  expect(pairFacts(pair).availability).toContain('Shipping is separate. You’ll see the shipping cost before you pay.');
  expect(pairFacts(pair).availability).not.toMatch(/\+ \$|shipping included/i);
  expect(productSchema(pair,image)?.offers).not.toHaveProperty('shippingDetails');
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
    expect(pairFacts(pair).availability).not.toContain('$');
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
