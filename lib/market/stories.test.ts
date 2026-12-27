import { describe, expect, it } from 'vitest';
import {
  canBuy,
  canTrade,
  takesOffers,
  photos,
  shoeName,
  sizeLabel,
  pairLabel,
  offerLabel,
  storyReels,
  start,
  step,
} from '../../apps/mobile/lib/market-stories';
import { listingAllowsCashOffer, listingAllowsTradeOffer } from './accepts-offers';
import { storyImages } from './listing-images';
import { buyNow } from './discovery';

const shoe = {
  id: 'a',
  brand: 'Nike',
  model: 'Freek',
  size: 9.5,
  listing_type: 'sell',
  price_cents: 6599,
  primary_image_url: 'side',
  story_images: ['side', 'heel', 'sole'],
  created_at: '2026-12-21',
};
const trade = {
  ...shoe,
  id: 'b',
  listing_type: 'trade',
  price_cents: null,
  accepts_offers: false,
  created_at: '2026-12-22',
};

describe('Shoe stories', () => {
  it('keeps the listing photo order and chosen clean image without duplicating the cover', () => {
    const rows = [
      { public_url: 'sole', display_order: 2 },
      { public_url: 'original', clean_public_url: 'side', use_clean: true, display_order: 0 },
      { public_url: 'heel', clean_public_url: 'other', use_clean: false, display_order: 1 },
    ];
    expect(photos({ ...shoe, story_images: storyImages(rows) })).toEqual(['side', 'heel', 'sole']);
    expect(rows[0].public_url).toBe('sole');
    expect(photos({ ...shoe, story_images: ['1', '2', '3', '4', '5', '6', '7'] })).toHaveLength(6);
  });
  it('does not create stories from sold, draft, duplicate or empty pairs', () => {
    const rows = [
      shoe,
      trade,
      shoe,
      { ...shoe, id: 'c', status: 'sold' },
      { ...shoe, id: 'd', status: 'draft' },
      { ...shoe, id: 'e', primary_image_url: null, story_images: [] },
    ];
    const reels = storyReels(rows);
    expect(reels[0].pairs.map((p) => p.id)).toEqual(['b', 'a']);
    expect(reels.find((r) => r.key === 'trade')?.pairs).toEqual([trade]);
    expect(reels.every((r) => r.pairs.every((p) => p === shoe || p === trade))).toBe(true);
    expect(storyReels(rows.slice(3))).toEqual([]);
  });
  it('stops after 12 pairs and keeps budget strictly below $100', () => {
    const rows = Array.from({ length: 15 }, (_, i) => ({
      ...shoe,
      id: String(i),
      price_cents: i ? 10000 : 9999,
    }));
    const reels = storyReels(rows);
    expect(reels[0].pairs).toHaveLength(12);
    expect(reels.find((r) => r.key === 'budget')?.pairs).toEqual([rows[0]]);
  });
  it('uses product labels and preserves cents and half sizes', () => {
    const row = { ...shoe, title: 'Secret name', school: 'School', seller_name: 'Other', model: '@example' };
    expect(shoeName(row)).toEqual('Nike');
    expect(shoeName({ ...shoe, brand: 'www.example.org', model: '555-555-0199' })).toBe('Wrestling shoes');
    expect(shoeName({ ...shoe, model: 'Nike Freek' })).toBe('Nike Freek');
    expect(sizeLabel(shoe)).toBe('9.5M / 11W');
    expect(pairLabel(shoe)).toBe('$65.99');
  });
  it('describes availability without suggesting a second action in the preview', () => {
    const offers = { ...shoe, price_cents: null };
    expect(pairLabel(offers)).toBe('Open to offers');
    expect(offerLabel(offers)).toBe('Open to offers');
    expect(offerLabel(shoe)).toBe('For sale');
    expect(offerLabel({ ...shoe, open_to_trade: true })).toBe('Sale or trade');
    expect(pairLabel(trade)).toBe('For trade');
    expect(pairLabel({ ...trade, listing_type: 'collection' })).toBe('Showcase');
  });
  it('matches existing checkout and offer rules including trade-only and showcase opt-outs', () => {
    for (const row of [
      shoe,
      trade,
      { ...shoe, price_cents: null },
      { ...shoe, open_to_trade: true, accepts_offers: false },
      { ...trade, listing_type: 'collection' },
      { ...trade, listing_type: 'collection', accepts_offers: true },
      { ...trade, listing_type: 'vault' },
    ]) {
      expect(canBuy(row)).toBe(buyNow(row));
      expect(canTrade(row)).toBe(listingAllowsTradeOffer(row));
      expect(takesOffers(row)).toBe(listingAllowsCashOffer(row));
    }
  });
  it('taps through photos, skips pairs on swipe and ends without looping', () => {
    const pairs = [shoe, trade];
    expect(step([], start, 1)).toBeNull();
    expect(step(pairs, start, -1)).toEqual(start);
    expect(step(pairs, start, 1)).toEqual({ pair: 0, photo: 1 });
    expect(step(pairs, start, 1, true)).toEqual({ pair: 1, photo: 0 });
    expect(step(pairs, { pair: 1, photo: 0 }, -1)).toEqual({ pair: 0, photo: 2 });
    expect(step(pairs, { pair: 1, photo: 0 }, -1, true)).toEqual(start);
    expect(step(pairs, { pair: 1, photo: 2 }, 1)).toBeNull();
  });
});
