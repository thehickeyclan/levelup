import { describe, expect, it } from 'vitest';
import { requiredListingPhotos } from './listing-photo-policy';
import { stripSellerPrivateListingFields } from './listing-private-fields';
import { mapTradeListingReview, TRADE_LISTING_REVIEW_SELECT } from './trade-listing-review';
import { getSellerProfile, sellerFallbackDisplayName } from './seller';
import { encodeSellerNotes } from '@/apps/mobile/lib/listing-presentation';
import { safeShoeDraft } from '../../apps/mobile/lib/shoe-copy';

const pair = {
  id: 'pair', title: 'Adidas Combat Speed 3', brand: 'Adidas', model: 'Combat Speed 3',
  size: 11, condition: 'good', status: 'active', listing_type: 'sell', accepts_offers: true,
  price_cents: 22500, shipping_cents: 1000, open_to_trade: false,
};
describe('seller facts', () => {
  it('grandfathers an active deal when a full edit only corrects facts', () => {
    const edit = { ...pair, description: 'See photos for sole wear.', condition: 'fair' };
    expect(requiredListingPhotos(pair, edit)).toBe(0);
    expect(requiredListingPhotos(pair, { ...pair, accepts_offers: false })).toBe(0);
  });
  it('still checks photos before publishing and adding deal options', () => {
    for (const status of ['archived','draft']) {
      expect(requiredListingPhotos({ ...pair, status }, pair)).toBe(3);
      expect(requiredListingPhotos({ ...pair, status }, { ...pair, listing_type: 'collection', accepts_offers: false })).toBe(1);
    }
    expect(requiredListingPhotos({ ...pair, accepts_offers: false }, pair)).toBe(3);
    expect(requiredListingPhotos(pair, { ...pair, open_to_trade: true })).toBe(3);
    const noCash = { ...pair, accepts_offers: false };
    const unpriced = { ...noCash, price_cents: null };
    expect(requiredListingPhotos(unpriced, noCash)).toBe(3);
    expect(requiredListingPhotos(noCash, unpriced)).toBe(3);
    expect(requiredListingPhotos(pair, { ...pair, price_cents: 22000 })).toBe(0);
    expect(requiredListingPhotos(pair, { ...pair, listing_type: 'trade' })).toBe(3);
  });
  it('keeps condition notes and scores out of buyer and trade responses', () => {
    const input = { ...pair, market_ai_analysis: [{ condition_summary: 'private', condition_score: 7 }],
      condition_source: 'ai', condition_summary: 'private', cosmetic_score: 6 };
    expect(stripSellerPrivateListingFields(input)).toEqual(pair);
    expect(input.market_ai_analysis).toHaveLength(1);
    const trade = mapTradeListingReview(input);
    expect(trade.condition).toBe('good');
    expect(JSON.stringify(trade)).not.toMatch(/private|summary|score/);
    expect(TRADE_LISTING_REVIEW_SELECT).not.toContain('market_ai_analysis');
  });
  it('only shows attested notes in trade review, never metadata or uncertain copy', () => {
    expect(mapTradeListingReview({...pair,description: 'Unverified legacy copy'}).description).toBeNull();
    expect(mapTradeListingReview({...pair,description: encodeSellerNotes('Original laces.')}).description).toBe('Original laces.');
  });
  it('uses one stable public alias without family data or an account prefix', async () => {
    const id = 'abcdef01-1234-5678-9012-123456789012';
    const name = sellerFallbackDisplayName(id);
    expect(name).toMatch(/^@[A-Z][a-z]+[A-Z][a-z]+\d{5}$/);
    expect(name).not.toContain('abcdef01');
    expect(name).not.toEqual(sellerFallbackDisplayName(id+'1'));
    expect(await getSellerProfile('guild', id)).toMatchObject({ displayName: name, school: null, photoUrl: null });
  });
  it('rejects technical marketing copy in generated drafts', () => {
    expect(safeShoeDraft('A full-length unisole for great grip.')).toBe('');
    expect(safeShoeDraft('fast '.repeat(36))).toBe('');
    expect(safeShoeDraft('Black uppers with silver stripes and red accents.')).toBe('Black uppers with silver stripes and red accents.');
  });
});
