import { describe, expect, it } from 'vitest';
import { calcMarketFees, calcMarketTradeFees } from '../fees';
import { comparison, ebayFee, roundBps, saleQuote, sellerPreview, standardCardEstimate } from './sale-fees';

function e(item: number, feeShipping = 0, tax = 0, store: 'none-or-starter' | 'basic-or-higher' = 'basic-or-higher') {
  return ebayFee({ item, feeShipping, tax, store });
}
function q(item: number, shipping = 0, tax = 0, sellerPays = false, kind: 'sale' | 'cash_and_trade' = 'sale') {
  const cost = standardCardEstimate(item + shipping + tax);
  return saleQuote({ item, shipping, tax, kind, processorCost: cost, sellerProcessing: sellerPays ? cost : 0 });
}
describe('isolated Guild fee proposal', () => {
  it('uses eBay item-category threshold on fee-bearing total and per-order cents', () => {
    expect(e(1000)).toMatchObject({ rateBps: 1270, perOrder: 30, total: 157 });
    expect(e(1001)).toMatchObject({ rateBps: 1270, perOrder: 40 });
    expect(e(14999)).toMatchObject({ rateBps: 1270, perOrder: 40 });
    expect(e(14999, 1)).toMatchObject({ basis: 15000, rateBps: 700, perOrder: 0, total: 1050 });
    expect(e(14000, 500, 500)).toMatchObject({ basis: 15000, total: 1050 });
    expect(e(14000, 0, 1000, 'none-or-starter')).toMatchObject({ rateBps: 800, total: 1200 });
    expect(e(14000, 0, 999, 'none-or-starter')).toMatchObject({ rateBps: 1360, perOrder: 40 });
    // Free-label authentication exception: no fee on shipping; tax still counts.
    expect(e(14000, 0, 500)).toMatchObject({ basis: 14500, rateBps: 1270, perOrder: 40 });
    expect(ebayFee({ item: 10000, feeShipping: 0, tax: 0, store: 'basic-or-higher', insertion: 35, allocatedStore: 25 }).total).toBe(1370);
  });
  it('quotes exact base payout and contingent first-sale credit; never fees shipping or tax', () => {
    const quote = saleQuote({ item: 14999, shipping: 900, tax: 1100, sellerProcessing: 0, processorCost: 523, postage: 850, kind: 'sale' });
    expect(quote).toMatchObject({ listingFee: 0, buyerTotal: 16999, commission: 750, payout: 15149,
      firstSaleCredit: 750, payoutIfCreditEarned: 15899, netAfterPostage: 14299,
      netAfterPostageIfCreditEarned: 15049, guildMarginBeforeOtherCosts: 227, guildMarginIfCreditEarned: -523 });
    expect(roundBps(110, 500)).toBe(6);
    expect(roundBps(109, 500)).toBe(5);
  });
  it('exhaustively meets 25% target at every cent from $1–$2,000 for both eBay fee tiers without pass-through', () => {
    for (let item = 100; item <= 200000; item++) {
      const guild = roundBps(item, 500);
      for (const store of ['basic-or-higher', 'none-or-starter'] as const) {
        const ebay = e(item, 0, 0, store);
        if (!comparison(guild, ebay.total).meets25Percent) throw Error('Counterexample at ' + item);
      }
    }
    // Examples where tax/shipping pushes a sub-$150 item into the cheaper tier.
    for (const [item, shipping, tax] of [[14999,1,0],[14000,500,500],[13000,1000,1000],[15000,1000,950]]) {
      expect(comparison(q(item, shipping, tax).mandatorySellerCost, e(item, shipping, tax).total).meets25Percent).toBe(true);
    }
  });
  it('flags processing pass-through exceptions and Guild economics', () => {
    expect(q(15000)).toMatchObject({ commission: 750, sellerProcessing: 0, guildMarginBeforeOtherCosts: 285, guildMarginIfCreditEarned: -465 });
    expect(comparison(q(15000).mandatorySellerCost, e(15000).total).savingsPercent).toBeCloseTo(28.5714);
    expect(q(15000,0,0,true).mandatorySellerCost).toBe(1215);
    expect(comparison(1215, e(15000).total).meets25Percent).toBe(false);
    expect(comparison(1215, e(15000,0,0,'none-or-starter').total).meets25Percent).toBe(false);
    expect(q(100).guildMarginBeforeOtherCosts).toBe(-28);
    expect(q(10000,1000,800).payout).toBe(10500);
  });
  it('cash-and-trade has exactly one cash-order commission, no first-sale credit, separate unchanged trade fee rail', () => {
    const cash = q(10000, 0, 0, false, 'cash_and_trade');
    const starter = calcMarketTradeFees({ bootAmountCents: 10000, paysBootFee: true });
    const receiver = calcMarketTradeFees({ bootAmountCents: 10000, paysBootFee: false });
    expect(cash).toMatchObject({ commission: 500, payout: 9500, firstSaleCredit: 0 });
    expect(starter.totalFeeCents).toBe(799);
    expect(receiver.totalFeeCents).toBe(499);
    expect(cash.payout - receiver.totalFeeCents).toBe(9001);
    expect(cash.commission + starter.totalFeeCents + receiver.totalFeeCents).toBe(1798);
    expect(calcMarketTradeFees({ bootAmountCents: 0, paysBootFee: true }).totalFeeCents).toBe(499);
    // Existing order calculator is deliberately untouched.
    expect(calcMarketFees(10000).feeCents).toBe(800);
  });
  it('shares exact non-live publish/accept preview, with the possible credit labeled conditional', () => {
    const input = { item: 15000, shipping: 1000, tax: 1280, sellerProcessing: 0, processorCost: 531, kind: 'sale' as const };
    const result = sellerPreview(input, true);
    expect(result).toEqual({
      listingFee: '$0.00', buyerTotal: '$172.80',
      rows: [
        { label: 'Pair price', amount: '$150.00' },
        { label: 'Guild commission (5%)', amount: '-$7.50' },
        { label: 'Buyer-paid shipping', amount: '$10.00' },
        { label: 'Base payout after verified completion', amount: '$152.50' },
        { label: 'First completed sale credit (if earned)', amount: '$7.50' },
        { label: 'Payout if credit earned', amount: '$160.00' },
      ],
    });
    expect(sellerPreview(input, false).rows).toHaveLength(4);
    expect(sellerPreview({ ...input, kind: 'cash_and_trade' }, true).rows).toHaveLength(4);
  });
  it('rejects noninteger, negative or overflowing inputs', () => {
    for (const bad of [-1, 0, 99, 100.5, Infinity, NaN, 2_147_483_648]) expect(() => q(bad)).toThrow();
    expect(() => q(2_147_483_647, 1)).toThrow();
    expect(() => e(10000,-1)).toThrow();
  });
});
