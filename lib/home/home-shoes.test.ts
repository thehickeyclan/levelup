import { describe, expect, it } from 'vitest';
import { homeShoes } from './home-shoes';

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
    { display_order: 1, public_url: 'other' },
    { display_order: 0, public_url: 'original', use_clean: true, clean_public_url: 'cover' },
  ],
};

describe('Homepage Market carousel', () => {
  it('uses the seller’s cover, same prices and sizing as Market, and no seller details', () => {
    expect(homeShoes([shoe])).toEqual([
      { id: 'one', name: 'Nike Tawa', image: 'cover', label: '$95', size: '9M / 10.5W' },
    ]);
  });
  it('skips drafts, sold pairs, photo-less shoes, vault and closed collections', () => {
    expect(
      homeShoes([
        { ...shoe, status: 'sold' },
        { ...shoe, status: 'draft' },
        { ...shoe, market_listing_images: [] },
        { ...shoe, listing_type: 'vault' },
        { ...shoe, listing_type: 'collection', accepts_offers: false },
      ]),
    ).toEqual([]);
  });
  it('omits the Other category when naming a custom model', () => {
    expect(homeShoes([{ ...shoe, brand: 'Other', model: 'Matbourne' }])[0].name).toBe('Matbourne');
  });
  it('distinguishes offers from trades', () => {
    expect(
      homeShoes([
        { ...shoe, listing_type: 'collection', accepts_offers: true },
        { ...shoe, id: 'two', listing_type: 'trade' },
      ]).map((x) => x.label),
    ).toEqual(['Open to offers', 'For trade']);
  });
  it('keeps the first ten eligible listings in feed order', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ ...shoe, id: String(i) }));
    expect(homeShoes(rows).map((x) => x.id)).toEqual(rows.slice(0, 10).map((x) => x.id));
  });
});
