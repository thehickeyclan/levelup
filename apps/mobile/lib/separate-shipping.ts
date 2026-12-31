import {NEW_SALE_FEE_VERSION,type SaleFeeVersion} from './market-fees';
/** Quote-first rollout: old offer acceptance only recognizes pending; new negotiations use
 * the existing countered status and this server-owned marker. No order or inventory hold. */
export const separateShippingNotice = 'Shipping is separate. You’ll see the shipping cost before you pay.';
export const shippingQuoteUnavailable = 'Checkout is temporarily unavailable while shipping quotes are being set up.';
/** Only advertise a cash offer when the same listing UI can actually open one. */
export function shippingAvailabilityCopy(canMakeCashOffer: boolean) {
  return shippingQuoteUnavailable + (canMakeCashOffer ? ' You can still make an offer.' : '');
}
export const nonbindingOfferNotice = 'Private price proposal — not binding. Shipping and applicable tax must be confirmed before you can pay.';
export const sellerShippingNotice = 'Shipping is paid by the buyer. Shipping quotes aren’t available yet.';
export const legacyOfferShippingNotice = 'This existing offer keeps its original postage terms.';
export function privateProposalNotice(role:'buyer'|'seller') {
  return role==='seller'
    ? 'Private price proposal — not binding. '+sellerShippingNotice
    : nonbindingOfferNotice;
}
export const quoteMarker = 'GUILD_QUOTE_REQUIRED_V1';
// Distinct server-owned suffix; V1 is immutable. Existing notes cannot acquire V2 by
// editing client input: the server appends its own terminal marker after the note.
export const flatSevenQuoteMarker = 'GUILD_QUOTE_REQUIRED_V2_FLAT7_20261231';
export const activeNegotiationFilter = 'status.eq.pending,and(status.eq.countered,message.like.*'+quoteMarker+'),and(status.eq.countered,message.like.*'+flatSevenQuoteMarker+')';
function endsMarker(message:unknown,marker:string){return typeof message==='string'&&(message===marker||message.endsWith('\n'+marker));}
export function offerFeeVersion(status:unknown,message:unknown,offerType:unknown):SaleFeeVersion{
 return offerType==='cash'&&wasQuoteProposal(status,message)&&endsMarker(message,flatSevenQuoteMarker)?NEW_SALE_FEE_VERSION:'legacy-tier';
}
export function needsNewShippingQuote(tenant: string, hasExistingOrder: boolean) {
  return tenant === 'guild' && !hasExistingOrder;
}
export function newOfferNeedsQuote(tenant: string, offerType: string) {
  return tenant === 'guild' && (offerType === 'cash' || offerType === 'cash_and_trade');
}
export function hasQuoteMarker(message: unknown) {
  return endsMarker(message,quoteMarker)||endsMarker(message,flatSevenQuoteMarker);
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
export function quoteNote(note: string|null, version:SaleFeeVersion='legacy-tier') {return [note,version===NEW_SALE_FEE_VERSION?flatSevenQuoteMarker:quoteMarker].filter(Boolean).join('\n');}
export function displayQuoteNote(note: string|null) {return note?.replace(new RegExp('(?:^|\\n)'+'(?:'+quoteMarker+'|'+flatSevenQuoteMarker+')$'),'')||null;}
