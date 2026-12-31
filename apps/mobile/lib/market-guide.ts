import { sellerFees, tradeFees } from './market-terms';
import { calcNewMarketSaleFees, calcMarketTradeFees } from './market-fees';
import { dollars, canBuy, takesOffers, canTrade, type StoryShoe } from './market-stories';
export const protection = [
  ['Secure payments', 'Pay through Guild checkout. Never send money in a message.'],
  ['Tracked shipping', 'Open Orders to follow the carrier’s tracking link once the seller adds it.'],
  [
    'Purchase protection',
    'Inspect your shoes before confirming receipt. Report a problem in Orders first. Refunds aren’t guaranteed.',
  ],
  ['Trading?', '$4.99 per person. Additional fees apply to cash trades.'],
] as const;
export const marketHelp = [
  [
    'buying',
    'Buying',
    'Pick a size and tap Buy Now, or send an offer. An offer leaves the pair available until accepted. New cash proposals are nonbinding. Shipping is separate; review shipping, applicable tax and exact total before you pay. New checkout is temporarily unavailable. Existing offers and orders retain their terms.',
  ],
  [
    'selling',
    'Selling',
    'In My Vault, choose a pair and set a price, take offers or accept trades. Show both shoes, the soles and the size tag. Describe any damage.',
  ],
  [
    'trading',
    'Trading',
    'Offer one available pair from your Vault. If cash is allowed, the person proposing the trade can add it. Review both shoes, fees and shipping before accepting. Each side pays for postage.',
  ],
  [
    'payments',
    'Payments',
    'Use Guild checkout. After a cash offer is accepted, pay within 24 hours. For a trade, complete payment steps within 72 hours. Check the deadline in your deal.',
  ],
  [
    'shipping',
    'Shipping',
    'Wait for payment in Orders. For new sales shipping is separate; quotes are being set up, not automatically quoted by a carrier. Existing orders preserve their original postage. Buy your own postage through Pirate Ship or your preferred service; a Guild prepaid label is not included. After drop-off, add the carrier and tracking number. Keep your receipt.',
  ],
  ['fees', 'Fees', sellerFees + ' ' + tradeFees],
  [
    'payouts',
    'Payouts',
    'Your item proceeds are the item price minus the platform fee. Any buyer-paid postage is added separately, with no commission on postage. You buy the label; actual net is payout minus label cost. Guild reviews delivery and disputes before payout; automatic direct Stripe payouts are not active. Existing accepted orders keep their original amounts.',
  ],
  [
    'disputes',
    'Disputes',
    'Open Orders and report the issue before confirming receipt. Keep the box, shipping label and photos of the shoes. Explain what differs from the listing.',
  ],
  [
    'protection',
    'Buyer and seller protection',
    'Use Guild for payment and keep the agreement in Messages. Compare the shoes with the listing before confirming. Save photos and proof of shipment. Guild does not authenticate shoes or guarantee refunds.',
  ],
] as const;
export function dealOptions(pair: StoryShoe) {
  const cash = takesOffers(pair),
    trade = canTrade(pair),
    buy = canBuy(pair);
  return {
    buy,
    cash,
    trade,
    action: cash ? 'Make Offer' : trade ? (buy ? 'Trade' : 'Propose Trade') : null,
    availability: [cash ? 'Open to offers' : '', trade ? 'Trades welcome' : ''].filter(Boolean).join(' · '),
  };
}
export function earnings(price: number, shipping = 0) {
  const { rate, feeCents, payoutCents } = calcNewMarketSaleFees(price);
  return (
    'Platform fee (' +
    Math.round(rate * 100) +
    '%) −' +
    dollars(feeCents) +
    ' · You earn ' +
    dollars(payoutCents) +
    ' before postage' +
    (shipping ? ' · +' + dollars(shipping) + ' shipping reimbursement' : '')
  );
}
export function totals(amount: number, shipping: number, trade: boolean) {
  const fee = trade ? calcMarketTradeFees({ paysBootFee: true, bootAmountCents: amount }).totalFeeCents : 0;
  const postage = amount ? shipping : 0;
  return { fee, postage, total: amount + postage + fee };
}
