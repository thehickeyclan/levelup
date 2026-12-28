import { conversationOffer } from './accepts-offers';
import { describe, it, expect } from 'vitest';
import { choice, match, stockTerms, safeShare, keyOf, shareText } from '../../apps/mobile/lib/collector';
import { founderIds, inventorySplit } from './pulse';
import { stripSellerPrivateListingFields } from './listing-private-fields';

const want = choice({ brand: 'ASICS', model: 'EX-EO', size: 9.5, budget: 175, trade: true });
const pair = {
  brand: 'Asics',
  model: 'Exeo',
  size: 8,
  available_sizes: [9.5],
  price_cents: 17500,
  listing_type: 'sell',
  id: 'a',
  status: 'active',
};
describe('Guild Market collection', () => {
  it('only offers valid actions inside a listing conversation', () => {
    expect(conversationOffer(pair)).toBe('Make offer');
    expect(conversationOffer({ ...pair, listing_type: 'trade' })).toBe('Offer trade');
    expect(conversationOffer({ ...pair, locked_buyer_id: 'reserved' })).toBeNull();
    expect(conversationOffer({ ...pair, accepts_offers: false })).toBeNull();
    expect(conversationOffer({ ...pair, status: 'traded' })).toBeNull();
  });
  it('respects actual stock, lifecycle, intent and budget', () => {
    expect(match(want, pair)).toBe(true);
    for (const change of [
      { price_cents: 17501 },
      { available_sizes: [] },
      { available_sizes: [9] },
      { status: 'draft' },
      { listing_type: 'collection', accepts_offers: false },
    ]) {
      expect(match(want, { ...pair, ...change })).toBe(false);
    }
  });
  it('normalizes model names without changing size', () => {
    expect(keyOf(want)).toBe(keyOf({ ...want, model: 'ex eo' }));
    expect(keyOf(want)).not.toBe(keyOf({ ...want, size: 9 }));
  });
  it('keeps numbers in models and interprets explicit sizes', () => {
    expect(stockTerms('Combat Speed 4')).toEqual({ words: ['combat', 'speed', '4'], size: null });
    expect(stockTerms('Freek size 9.5')).toEqual({ words: ['freek'], size: 9.5 });
    expect(stockTerms('11M').size).toBe(11);
    for (const [term, size] of [
      ['size 11', 11],
      ['size 4', 4],
      ['10.5M', 10.5],
      ['size 11.0', 11],
    ]) {
      expect(stockTerms('Combat Speed 4 ' + term)).toEqual({ words: ['combat', 'speed', '4'], size });
    }
  });
  it('rejects bad input', () => {
    for (const change of [
      { model: '@user' },
      { brand: '5555555555' },
      { size: 8.4 },
      { size: 0 },
      { budget: -50 },
      { budget: Infinity },
    ])
      expect(() => choice({ ...want, ...change })).toThrow();
  });
  it('shares just the public fields', () => {
    expect(safeShare([want])).toEqual(['ASICS EX-EO · US M 9.5']);
    expect(shareText([want], 'guild')).not.toMatch(/175|budget|trade/i);
    expect(
      stripSellerPrivateListingFields({
        id: 1,
        locked_buyer_id: 2,
        purchase_source: 'x',
        collector_notes: 'x',
        purchase_price_cents: 1,
      }),
    ).toEqual({ id: 1 });
  });
  it('does not assume founder accounts', () => {
    const id = '11111111-2222-3333-4444-555555555555';
    const p = {
      seller_id: id,
      locked_buyer_id: null,
      listing_type: 'sell',
      price_cents: 1500,
      open_to_trade: true,
    };
    const rows = [p, { ...p, seller_id: 'x' }, { ...p, seller_id: 'x', locked_buyer_id: 'a' }];
    expect(inventorySplit(rows, founderIds('bad')).founder).toBeNull();
    expect(inventorySplit(rows, founderIds(id))).toEqual({
      founder: 1,
      other: 2,
      sellers: 1,
      buy: 2,
      trade: 2,
    });
  });
});
