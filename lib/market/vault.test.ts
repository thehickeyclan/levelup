import { describe, it, expect } from 'vitest';
import { vaultMode, vaultPatch, verifyVaultSave, saleCents, postageCents, vaultLabel } from '../../apps/mobile/lib/vault';
import {
  listingAllowsCashOffer,
  listingAllowsTradeOffer,
  normalizeListingAcceptsOffers,
} from './accepts-offers';
import { takesOffers, canTrade, canBuy, shoeName } from '../../apps/mobile/lib/market-stories';
import { isListingModeChange } from './listing-mode-guards';

const old = { listing_type: 'collection', price_cents: null, accepts_offers: true };
describe('My Vault', () => {
  it.each([
    ['vault', false, false, false],
    ['offers', true, false, false],
    ['trade', false, true, false],
    ['sell', true, true, true],
  ] as const)('keeps %s consistent from seller to buyer', (mode, cash, trade, buy) => {
    const patch = vaultPatch(mode, '74.99', true, true, old);
    const saved = {
      id: 'shoe',
      ...patch,
      accepts_offers: normalizeListingAcceptsOffers(
        patch.listing_type,
        patch.price_cents,
        patch.accepts_offers,
      ),
    };
    expect(vaultMode(saved)).toBe(mode);
    expect(verifyVaultSave(saved, patch)).toBeUndefined();
    expect(isListingModeChange(patch, old.listing_type)).toBe(true);
    expect(listingAllowsCashOffer(saved)).toBe(cash);
    expect(listingAllowsTradeOffer(saved)).toBe(trade);
    expect(takesOffers(saved)).toBe(cash);
    expect(canTrade(saved)).toBe(trade);
    expect(canBuy(saved)).toBe(buy);
  });
  it('keeps exact cents and current shipping on edits', () => {
    const sale = vaultPatch('sell', '74.99', false, false, { listing_type: 'sell', price_cents: 7299 });
    expect(sale.price_cents).toBe(7499);
    expect(sale.shipping_cents).toBeUndefined();
    expect(vaultLabel(sale)).toBe('For sale · $74.99');
    expect(listingAllowsCashOffer(sale)).toBe(false);
  });
  it('handles legacy pairs without silently switching off offers', () => {
    expect(vaultMode({ ...old, listing_type: 'vault', accepts_offers: false })).toBe('offers');
    expect(vaultMode({ ...old, listing_type: 'sell' })).toBe('offers');
    expect(vaultMode({ ...old, accepts_offers: null })).toBe('offers');
  });
  it('allows free or fractional postage but rejects item prices below the checkout minimum', () => {
    expect(postageCents('0.00')).toBe(0);
    expect(postageCents('0.99')).toBe(99);
    expect(postageCents('')).toBeNull();
    expect(saleCents('1.00')).toBe(100);
  });
  it.each(['0', '0.99', '-10', '1.234', '', '5e3', 'Infinity', '9999999999999'])(
    'rejects %s as a price',
    (value) => {
      expect(saleCents(value)).toBeNull();
      expect(() => vaultPatch('sell', value, false, false, old)).toThrow();
    },
  );
  it('does not claim a pair is display only unless confirmed', () => {
    expect(() => verifyVaultSave(old, vaultPatch('vault', '', false, false, old))).toThrow();
  });
  it('omits contact text from the story title', () => {
    expect(shoeName({ id: '1', brand: 'Nike', model: '@user', price_cents: null })).toBe('Nike');
  });
});
