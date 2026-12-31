/** Quote-first rollout: old offer acceptance only recognizes pending; new negotiations use
 * the existing countered status and this server-owned marker. No order or inventory hold. */
export const separateShippingNotice = 'Shipping is separate. You’ll see the shipping cost before you pay.';
export const shippingQuoteUnavailable = 'Checkout is temporarily unavailable while shipping quotes are being set up. You can still make an offer or message the seller.';
export const nonbindingOfferNotice = 'Private price proposal — not binding. Shipping and applicable tax must be confirmed before you can pay.';
export const quoteMarker = 'GUILD_QUOTE_REQUIRED_V1';
export const activeNegotiationFilter = 'status.eq.pending,and(status.eq.countered,message.like.*'+quoteMarker+')';
export function needsNewShippingQuote(tenant: string, hasExistingOrder: boolean) {
  return tenant === 'guild' && !hasExistingOrder;
}
export function newOfferNeedsQuote(tenant: string, offerType: string) {
  return tenant === 'guild' && (offerType === 'cash' || offerType === 'cash_and_trade');
}
export function hasQuoteMarker(message: unknown) {
  return typeof message === 'string' && (message===quoteMarker || message.endsWith('\n'+quoteMarker));
}
export function quoteRequired(status: unknown, message: unknown) {
  return status === 'countered' && hasQuoteMarker(message);
}
export function wasQuoteProposal(status: unknown, message: unknown) {
  return ['countered','expired','declined','withdrawn'].includes(String(status)) && hasQuoteMarker(message);
}
export function activeNegotiation(status: unknown,message: unknown) {
  return status==='pending'||quoteRequired(status,message);
}
export function quoteNote(note: string|null) {return [note,quoteMarker].filter(Boolean).join('\n');}
export function displayQuoteNote(note: string|null) {return note?.replace(new RegExp('(?:^|\\n)'+quoteMarker+'$'),'')||null;}
