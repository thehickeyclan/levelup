// Shared checkout language for web and Expo. Only describe the current flow.
export const saleSteps =
  'Pay through Guild’s Stripe checkout. Review the item price and separately listed postage before payment. The seller buys postage and adds tracking. Check the shoes before confirming delivery in Orders. Report a problem there first if something is wrong.';
export const sellerSteps =
  'Wait for payment. Buy a label through Pirate Ship or another service. After drop-off, add the carrier and tracking number in Orders. Your payout includes any separately collected postage, with no Guild commission on postage. You buy the label; actual net is payout minus label cost. Guild reviews delivery and open disputes before recording payout; automatic direct Stripe payouts are not active.';
export const sellerFees =
  'Unlimited free listings. New cash-only shoe sales: 7% all-in Platform fee on the item price, card processing included. $25 minimum sale. No fee on shipping or tax. Buyer pays separate shipping and applicable tax. Existing offers, counters and orders keep their original fee terms. New private price proposals are nonbinding; new checkout is unavailable until shipping and tax are confirmed.';
export const tradeFees =
  'Trades cost $4.99 per person. For a trade with cash, the person who starts the trade pays an extra 3% of the cash amount. The existing cash-sale tier also applies to the cash portion: 10% under $100, 8% from $100 to $199.99, 7% from $200 to $399.99 and 6% at $400 or more. These legacy tiers also apply to pre-cutover cash offers. No separate card processing fee.';
export const dealGuide = [saleSteps, sellerSteps, sellerFees, tradeFees].join('\n\n');
