import { describe, expect, it } from 'vitest';
import { calcMarketFees, marketSellerPayout, listingAmountError } from './fees';

describe('Seller buys postage', () => {
  const order = { amount_cents: 11500, shipping_cents: 800, platform_fee_cents: 920, seller_payout_cents: 10580 };
  it('credits postage once on old and new unpaid orders', () => {
    expect(marketSellerPayout(order)).toBe(11380);
    expect(marketSellerPayout({ ...order, seller_payout_cents: 11380 })).toBe(11380);
    expect(marketSellerPayout({ ...order, shipping_cents: 0 })).toBe(10580);
  });
  it('never changes a recorded payout', () => {
    expect(marketSellerPayout({ ...order, seller_paid_at: '2026-12-26' })).toBe(10580);
  });
  it.each([9999,10000,19999,20000,39999,40000])('keeps the item-only fee at %i cents', price => {
    const { feeCents, payoutCents } = calcMarketFees(price);
    expect(marketSellerPayout({ ...order, amount_cents: price, platform_fee_cents: feeCents,
      seller_payout_cents: payoutCents })).toBe(price + 800 - feeCents);
  });
  it.each([{ shipping_cents: -1 }, { shipping_cents: 1.2 }, { shipping_cents: null },
    { seller_payout_cents: 12180 }, { platform_fee_cents: 10 }, { amount_cents: 0 }])('blocks inconsistent amounts %o', change => {
    expect(marketSellerPayout({ ...order, ...change })).toBeNull();
  });
});

describe('Listing validation at publish time', () => {
  it('supports unpriced offers and zero postage without accepting malformed amounts', () => {
    expect(listingAmountError(null, 0)).toBeNull();
    expect(listingAmountError(100, 0)).toBeNull();
    expect(listingAmountError(99, 500)).toBeTruthy();
    expect(listingAmountError(100, -1)).toBeTruthy();
    expect(listingAmountError(100, 1.5)).toBeTruthy();
    expect(listingAmountError(100, '100')).toBeTruthy();
  });
});
