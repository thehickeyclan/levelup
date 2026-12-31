/**
 * Platform fee on item price only — never on shipping. Seller pays via payout deduction.
 *
 * The legacy schedule is frozen for existing contracts and trades.
 * New cash-only proposals use the explicit flat-seven version below.
 */

export const MARKET_EBAY_STYLE_SELLER_FEE_RATE = 0.1325;
export const MARKET_EBAY_DISCOUNT_TARGET = 0.2;
export const MARKET_MAX_SELLER_FEE_RATE =
  MARKET_EBAY_STYLE_SELLER_FEE_RATE * (1 - MARKET_EBAY_DISCOUNT_TARGET);

export function getMarketFeeRate(priceCents: number): number {
  const rate = priceCents < 10000 ? 0.1 : priceCents < 20000 ? 0.08 : priceCents < 40000 ? 0.07 : 0.06;

  return Math.min(rate, MARKET_MAX_SELLER_FEE_RATE);
}

export function calcMarketFees(priceCents: number) {
  const rate = getMarketFeeRate(priceCents);
  const feeCents = Math.round(priceCents * rate);
  return { feeCents, payoutCents: priceCents - feeCents, rate };
}

// Immutable version tied to the original offer record; never change this formula.
// No seller processing surcharge; shipping/tax never enter this item-only function.
export const NEW_SALE_MINIMUM_CENTS = 2500;
export const NEW_SALE_FEE_VERSION = 'guild-sale-flat7-v1' as const;
export type SaleFeeVersion = typeof NEW_SALE_FEE_VERSION | 'legacy-tier';
export function calcNewMarketSaleFees(priceCents: number) {
  if (!Number.isSafeInteger(priceCents) || priceCents < NEW_SALE_MINIMUM_CENTS || priceCents > 2147483647)
    throw Error('Enter a shoe price of at least $25.');
  const feeCents = Math.floor((priceCents * 7 + 50) / 100);
  return { feeCents, payoutCents: priceCents - feeCents, rate: 0.07 };
}
export function calcVersionedMarketFees(priceCents: number, version: SaleFeeVersion) {
  return version === NEW_SALE_FEE_VERSION ? calcNewMarketSaleFees(priceCents) : calcMarketFees(priceCents);
}
// Existing unchanged prices can be edited without repricing active inventory.
export function newSaleListingMinimumError(tenant:string, existing:{status:unknown;listing_type:unknown;price_cents:unknown}, next:{status:unknown;listing_type:unknown;price_cents:unknown}) {
  if (tenant!=='guild'||next.status!=='active'||next.listing_type!=='sell') return null;
  if (existing.status==='active'&&existing.listing_type==='sell'&&existing.price_cents===next.price_cents) return null;
  return typeof next.price_cents==='number'&&Number.isSafeInteger(next.price_cents)&&next.price_cents>=NEW_SALE_MINIMUM_CENTS&&next.price_cents<=2147483647 ? null : 'Enter a shoe price of at least $25.';
}
export const MARKET_TRADE_FEE_CENTS = 499;
export const MARKET_TRADE_BOOT_FEE_RATE = 0.03;

export function calcMarketTradeFees({
  bootAmountCents,
  paysBootFee,
}: {
  bootAmountCents?: number | null;
  paysBootFee: boolean;
}) {
  const normalizedBootCents = Math.max(0, Number(bootAmountCents ?? 0));
  const bootFeeCents = paysBootFee ? Math.round(normalizedBootCents * MARKET_TRADE_BOOT_FEE_RATE) : 0;

  return {
    baseFeeCents: MARKET_TRADE_FEE_CENTS,
    bootFeeCents,
    totalFeeCents: MARKET_TRADE_FEE_CENTS + bootFeeCents,
    bootFeeRate: MARKET_TRADE_BOOT_FEE_RATE,
  };
}

export function listingAmountError(price: unknown, shipping: unknown) {
  // A null price is still valid for unpriced offers and collection pairs.
  if (
    price != null &&
    (typeof price !== 'number' || !Number.isSafeInteger(price) || price < 100 || price > 2147483647)
  )
    return 'Enter a price of at least $1.';
  if (
    shipping !== undefined &&
    (typeof shipping !== 'number' || !Number.isSafeInteger(shipping) || shipping < 0 || shipping > 2147483647)
  )
    return 'Enter separate postage in dollars, or 0 if no postage is collected.';
  return null;
}
