/**
 * NON-LIVE pricing research. No runtime imports, routes, flags or migrations.
 * Amounts are integer USD cents. First-sale credit is a conditional proposal.
 */
export const DRAFT_POLICY = 'guild-sale-5pct-proposal-v1' as const;
const MAX_CENTS = 2_147_483_647;
function cents(value: number, minimum = 0): number {
  if (!Number.isSafeInteger(value) || value < minimum || value > MAX_CENTS) throw Error('Invalid cents');
  return value;
}
function sum(...values: number[]): number {
  return cents(values.reduce((total, n) => total + cents(n), 0));
}
export function roundBps(amount: number, bps: number): number {
  cents(amount);
  if (!Number.isInteger(bps) || bps < 0 || bps > 10000) throw Error('Invalid rate');
  return Math.floor((amount * bps + 5000) / 10000);
}

/** Published US Men's/Women's Athletic Shoes fee schedule; one item per order.
 * feeShipping is fee-bearing shipping, not necessarily actual buyer shipping:
 * Authenticity Guarantee free-label sales and some other shipping cases exclude shipping.
 * Tax/handling/other amounts must be supplied as actual amounts, not guessed.
 */
export function ebayFee(input: {
  item: number; feeShipping: number; tax: number; handling?: number; other?: number;
  store: 'none-or-starter' | 'basic-or-higher'; insertion?: number; allocatedStore?: number;
}) {
  const basis = sum(cents(input.item, 100), input.feeShipping, input.tax, input.handling ?? 0, input.other ?? 0);
  const high = basis >= 15000;
  const rateBps = input.store === 'basic-or-higher' ? (high ? 700 : 1270) : (high ? 800 : 1360);
  const perOrder = high ? 0 : basis <= 1000 ? 30 : 40;
  const percentage = roundBps(basis, rateBps);
  return { basis, rateBps, percentage, perOrder, total: sum(percentage, perOrder, input.insertion ?? 0, input.allocatedStore ?? 0) };
}
/** Illustrative standard US domestic card rate, not an assertion of Guild's negotiated fees. */
export function standardCardEstimate(charged: number) {
  return sum(roundBps(charged, 290), 30);
}
export function saleQuote(input: {
  item: number; shipping: number; tax: number; 
  sellerProcessing: number; processorCost: number; postage?: number;
  kind: 'sale' | 'cash_and_trade';
}) {
  const item = cents(input.item, 100);
  const buyerTotal = sum(item, input.shipping, input.tax);
  const commission = roundBps(item, 500);
  const sellerProcessing = cents(input.sellerProcessing);
  const processorCost = cents(input.processorCost);
  if (sellerProcessing > processorCost) throw Error('Processing charge exceeds modeled cost');
  const mandatorySellerCost = sum(commission, sellerProcessing);
  // Cash-and-trade: cash order commission only; trade fee rail remains separate.
  const payout = sum(item, input.shipping) - mandatorySellerCost;
  if (payout < 0) throw Error('Seller payout would be negative');
  const credit = input.kind === 'sale' ? commission : 0;
  return {
    version: DRAFT_POLICY, listingFee: 0, buyerTotal, commission, sellerProcessing,
    mandatorySellerCost, payout, firstSaleCredit: credit,
    payoutIfCreditEarned: sum(payout, credit),
    netAfterPostage: input.postage === undefined ? null : payout - cents(input.postage),
    netAfterPostageIfCreditEarned: input.postage === undefined ? null : payout + credit - cents(input.postage),
    guildMarginBeforeOtherCosts: commission + sellerProcessing - processorCost,
    guildMarginIfCreditEarned: commission + sellerProcessing - processorCost - credit,
  };
}
export function comparison(guildMandatory: number, ebayMandatory: number) {
  cents(guildMandatory); cents(ebayMandatory, 1);
  return {
    meets25Percent: 4 * guildMandatory <= 3 * ebayMandatory,
    savingsPercent: 100 * (ebayMandatory - guildMandatory) / ebayMandatory,
  };
}

function dollars(amount: number): string {
  const absolute = Math.abs(amount);
  return (amount < 0 ? '-$' : '$') + Math.floor(absolute / 100) + '.' + String(absolute % 100).padStart(2, '0');
}
/** Draft-only view model for both publish and acceptance. No public UI imports.
 * Base transfer and conditional bonus are separate; never imply unconditional
 * eligibility from an unverified account or an outstanding concurrent order.
 */
export function sellerPreview(input: Parameters<typeof saleQuote>[0], creditMayBeAvailable: boolean) {
  const quote = saleQuote(input);
  const rows = [
    { label: 'Pair price', amount: dollars(input.item) },
    { label: 'Guild commission (5%)', amount: dollars(-quote.commission) },
    ...(quote.sellerProcessing ? [{ label: 'Payment processing', amount: dollars(-quote.sellerProcessing) }] : []),
    { label: 'Buyer-paid shipping', amount: dollars(input.shipping) },
    { label: 'Base payout after verified completion', amount: dollars(quote.payout) },
    ...(creditMayBeAvailable && quote.firstSaleCredit ? [
      { label: 'First completed sale credit (if earned)', amount: dollars(quote.firstSaleCredit) },
      { label: 'Payout if credit earned', amount: dollars(quote.payoutIfCreditEarned) },
    ] : []),
    ...(quote.netAfterPostage !== null ? [{ label: 'Base proceeds after postage', amount: dollars(quote.netAfterPostage) }] : []),
  ];
  return { rows, buyerTotal: dollars(quote.buyerTotal), listingFee: dollars(quote.listingFee) };
}
