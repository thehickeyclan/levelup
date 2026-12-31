import { describe, expect, it } from 'vitest';
import {
  listingSummary,
  samePhotoOrder,
  shoeSize,
  shoeNext,
  shoeSteps,
} from '../../apps/mobile/lib/shoe-wizard';
import { MARKET_MENS_SHOE_SIZES } from './listing-sizes';

describe('Shoe posting wizard', () => {
  it('reserves public posting for the preview', () => {
    expect(shoeNext.length).toBe(shoeSteps.length);
    expect(shoeSteps[shoeNext.indexOf('Post publicly')]).toBe('Preview');
  });
  it('keeps sale, trade, offers and display-only terms distinct', () => {
    const summary = (mode: Parameters<typeof listingSummary>[0]) =>
      listingSummary(mode, '79.50', true, true);
    expect(summary('sell')).toBe('$79.50 · Shipping is separate. You’ll see the shipping cost before you pay. · Offers welcome · Open to trades');
    expect(summary('trade')).toBe('Trade only');
    expect(summary('offers')).toBe('Open to offers · No set price · Shipping is separate. You’ll see the shipping cost before you pay.');
    expect(summary('vault')).toBe('Public Vault · No offers or trades');
    expect(listingSummary('sell', '400', false, false)).toBe('$400 · Shipping is separate. You’ll see the shipping cost before you pay.');
    expect(listingSummary('sell', '', false, false)).toBe('');
  });
  it('checks the exact cover, all photo IDs and order', () => {
    const a = { id: 'cover' },
      b = { id: 'other' };
    expect(samePhotoOrder([a, b], [a, b])).toBe(true);
    for (const saved of [[], [a], [a, b, b], [b, a], [a, a]])
      expect(samePhotoOrder([a, b], saved)).toBe(false);
    expect(samePhotoOrder([], [])).toBe(false);
  });
  it('matches native sizes to the web picker', () => {
    for (const size of MARKET_MENS_SHOE_SIZES) expect(shoeSize(String(size))).toBe(size);
    for (const invalid of ['0', '3.5', '9.75', '16.5', 'same', '1e1', ''])
      expect(shoeSize(invalid)).toBeNull();
  });
});
