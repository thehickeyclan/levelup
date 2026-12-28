import { describe, expect, it } from 'vitest';
import { featuredPhotoIds, homeShoes } from './home-shoes';

const shoe = {
  id: 'one',
  status: 'active',
  listing_type: 'sell',
  brand: 'Nike',
  model: 'Tawa',
  size: 9,
  price_cents: 9500,
  seller_id: 'private',
  market_listing_images: [
    { id: 'side', display_order: 1, public_url: 'other' },
    { id: 'front', display_order: 0, public_url: 'original', use_clean: true, clean_public_url: 'cover' },
  ],
};

describe('Homepage Market carousel', () => {
  it('uses the selected photo variant, same prices and sizing as Market, and no seller details', () => {
    expect(homeShoes([shoe], ['front'])).toEqual([
      { id: 'one', name: 'Nike Tawa', image: 'cover', label: '$95', size: '9M / 10.5W' },
    ]);
  });
  it.each([
    { ...shoe, status: 'sold' },
    { ...shoe, status: 'draft' },
    { ...shoe, market_listing_images: [] },
    { ...shoe, listing_type: 'vault' },
    { ...shoe, listing_type: 'collection', accepts_offers: false },
  ])('excludes ineligible featured pairs %#', (row) => {
    expect(homeShoes([row], ['front'])).toEqual([]);
  });
  it('omits the Other category when naming a custom model', () => {
    expect(homeShoes([{ ...shoe, brand: 'Other', model: 'Matbourne' }], ['front'])[0].name).toBe('Matbourne');
  });
  it('distinguishes offers from trades', () => {
    expect(
      homeShoes([
        { ...shoe, listing_type: 'collection', accepts_offers: true },
        { ...shoe, id: 'two', listing_type: 'trade', market_listing_images: [{ id: 'trade', display_order: 0, public_url: 'trade.jpg' }] },
      ], ['front', 'trade']).map((x) => x.label),
    ).toEqual(['Open to offers', 'For trade']);
  });
  it('leads with selected views even when the seller changes the cover or another pair posts', () => {
    const newest = { ...shoe, id: 'new', market_listing_images: [{ id: 'sole', display_order: 0, public_url: 'sole.jpg' }] };
    expect(homeShoes([newest, shoe], ['side', 'front'])).toEqual([
      { id: 'one', name: 'Nike Tawa', image: 'other', label: '$95', size: '9M / 10.5W' },
    ]);
    expect(homeShoes([newest, shoe], ['missing'])).toEqual([]);
  });

  it('keeps the four launch views in order and removes unavailable pairs', () => {
    const rows = featuredPhotoIds.map((id, i) => ({
      ...shoe, id: String(i), market_listing_images: [{ id, display_order: 0, public_url: 'original' }],
    })).reverse();
    const result = homeShoes(rows, featuredPhotoIds);
    expect(result.map(pair => pair.name)).toEqual([
      'Cronin Combat Speed', 'adidas Combat Speed 4 Custom', 'ASICS EX-EO Russians', 'adidas Combat Speed III',
    ]);
    expect(result.map(pair => pair.id)).toEqual(['0','1','2','3']);
    rows[0].status = 'sold';
    expect(homeShoes(rows, featuredPhotoIds)).toHaveLength(3);
  });

  it('fills vacancies in editorial order and stops after ten available pairs', () => {
    const rows = Array.from({ length: 13 }, (_, i) => ({
      ...shoe,
      id: String(i),
      status: i === 12 ? 'sold' : 'active',
      market_listing_images: [{ id: String(i), display_order: 0, public_url: 'photo.jpg' }],
    }));
    const order = rows.map((row) => row.id).reverse();
    expect(homeShoes(rows, order).map((pair) => pair.id)).toEqual(order.slice(1, 11));
  });
});
