/** New cash commitments are paused until transaction-specific postage and exact total are available. */
export const separateShippingNotice = 'Shipping is separate. You’ll see the shipping cost before you pay.';
export const shippingQuoteUnavailable = 'New cash checkout is temporarily unavailable while shipping quotes are being set up. You can still message the seller.';
export function needsNewShippingQuote(tenant: string, hasExistingOrder: boolean) {
  return tenant === 'guild' && !hasExistingOrder;
}
export function blocksNewCashOffer(tenant: string, offerType: string) {
  return tenant === 'guild' && (offerType === 'cash' || offerType === 'cash_and_trade');
}
