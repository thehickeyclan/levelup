import { describe, it, expect } from 'vitest';
import { dealOptions, earnings, totals } from '../../apps/mobile/lib/market-guide';
import { negotiation, type Deal } from '../../apps/mobile/lib/negotiation';
import { availabilityPatch, saleSettings } from '../../apps/mobile/lib/vault';
import {
  listingAllowsCashOffer,
  listingAllowsTradeOffer,
  normalizeListingAcceptsOffers,
} from './accepts-offers';
const current = { listing_type: 'sell', price_cents: 75000, accepts_offers: false, open_to_trade: false };
describe('shared deal terms', () => {
  for (const buy of [true, false])
    for (const cash of [true, false])
      for (const trade of [true, false]) {
        it('buy ' + buy + ' cash ' + cash + ' trade ' + trade, () => {
          const patch = availabilityPatch(current, buy, '750', cash, trade, true, '50');
          const { minimum, ...listing } = patch;
          const saved = {
            ...listing,
            id: 'pair',
            accepts_offers: normalizeListingAcceptsOffers(
              listing.listing_type,
              listing.price_cents,
              listing.accepts_offers,
            ),
          };
          expect(dealOptions(saved)).toMatchObject({
            buy,
            cash,
            trade,
            action: cash ? 'Make Offer' : trade ? (buy ? 'Trade' : 'Propose Trade') : null,
          });
          expect(saleSettings(saved)).toEqual({ buy, cash, trade });
          expect(listingAllowsCashOffer(saved)).toBe(cash);
          expect(listingAllowsTradeOffer(saved)).toBe(trade);
          expect(minimum).toBe(cash ? 5000 : null);
          expect(availabilityPatch(current, buy, '750', cash, trade, false, '').status).toBe('archived');
        });
      }
  it.each([
    [9999, '10%', '$89.99'],
    [10000, '8%', '$92'],
    [19999, '8%', '$183.99'],
    [20000, '7%', '$186'],
    [39999, '7%', '$371.99'],
    [40000, '6%', '$376'],
    [75000, '6%', '$705'],
  ] as const)('item only at %i', (p, rate, payout) => {
    expect(earnings(p, 1000)).toContain(rate);
    expect(earnings(p, 1000)).toContain(payout);
    expect(earnings(p, 1000)).toContain('+$10 shipping');
  });
  it('includes trade and cash charges once', () => {
    expect(totals(0, 1000, true)).toEqual({ fee: 499, postage: 0, total: 499 });
    expect(totals(10000, 1000, true)).toEqual({ fee: 799, postage: 1000, total: 11799 });
    expect(totals(65000, 1000, false)).toEqual({ fee: 0, postage: 1000, total: 66000 });
  });
  it('alternates replies and disables expired or settled actions', () => {
    const now = Date.now();
    const d = {
      expires: new Date(now + 5000).toISOString(),
      history: [],
      seller: true,
      status: 'pending',
      amount: 5000,
    } as unknown as Deal;
    expect(negotiation(d, now).turn).toBe(true);
    d.history.push({ amount: 5000, seller: false, at: '' });
    expect(negotiation(d, now).turn).toBe(false);
    d.seller = false;
    expect(negotiation(d, now).turn).toBe(true);
    expect(negotiation(d, now + 5000).turn).toBe(false);
    for (const status of ['declined', 'accepted', 'expired', 'withdrawn'])
      expect(negotiation({ ...d, status }, now).turn).toBe(false);
  });
});
