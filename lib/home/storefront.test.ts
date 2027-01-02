import { expect, it } from 'vitest';
import { publicPair } from '@/lib/market/search-pairs';
import { storefront } from './storefront';

const id = '55fd68ca-0708-411f-b860-c7da17c2dc58';
const pair = publicPair({
  id, brand: 'Cronin', model: 'Combat Speed', sizes: [9, 10], listing_type: 'collection',
  condition: 'new', price_cents: null, buy: false, swap: false, offers: true,
})!;
const row = {
  id, listing_type: 'collection', colorway: 'Pink', price_cents: null,
  market_listing_images: [{ public_url: 'https://example.org/' + id + '/1781897495757.jpg', display_order: 0 }],
};

const ahead = ['z', 'a', 'c', 'b'];
const rowsAhead = ahead.map(id => ({ ...row, id }));
const pairsAhead = ahead.map(id => ({ ...pair, id, brand: 'Nike' }));

it('keeps latest in publication order regardless of catalog ID or featured rank', async () => {
  const latest = await storefront([...rowsAhead, row], [pair, ...pairsAhead], ['/market/shoes/nike']);
  expect(latest.latest.map(s => s.id)).toEqual(ahead);
  expect((await storefront([row], [pair], [])).featured).toEqual([]);
  expect(latest.featured.map(s => s.id)).toEqual([id]);
  expect(latest.latest[1]).toMatchObject({ label: 'Open to offers', size: 'US M 9, 10' });
  expect(latest.brands.map(b => b.href)).toEqual(['/market?brand=Cronin', '/market/shoes/nike']);
});
it('shows no unstocked, changed-price or photo-less listings', async () => {
  for (const rows of [[], [{ ...row, price_cents: 100 }], [{ ...row, market_listing_images: [] }], [{ ...row, listing_type: 'trade' }]]) {
    expect(await storefront(rows, [pair], [])).toEqual({ featured: [], latest: [], brands: [] });
  }
  expect((await storefront([row], [], [])).latest).toEqual([]);
});
it('retires a feature after a color, cover, model or offer change', async () => {
  for (const changed of [{ ...row, colorway: 'Blue' }, { ...row, market_listing_images: [{ public_url: 'https://example.org/replacement', display_order: 0 }] }]) {
    expect((await storefront([...rowsAhead, changed], [pair, ...pairsAhead], [])).featured).toEqual([]);
  }
  for (const changed of [{ ...pair, model: 'Other' }, { ...pair, accepts_offers: false }]) {
    expect((await storefront([...rowsAhead, row], [changed, ...pairsAhead], [])).featured).toEqual([]);
  }
});
