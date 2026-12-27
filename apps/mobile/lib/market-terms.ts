// Shared checkout language for web and Expo. Only describe the current flow.
export const saleSteps =
  'Pay in Guild. The seller buys postage and adds tracking. Check the shoes before confirming delivery in Orders. Report a problem there first if something is wrong.';
export const sellerSteps =
  'Wait for payment. Buy a label through Pirate Ship or another service. After drop-off, add the carrier and tracking number in Orders. Your payout includes what the buyer paid for shipping. Payouts follow delivery confirmation and a check for open disputes.';
export const sellerFees =
  'Seller fee on the pair only — 10% under $100, 8% from $100 to $199.99, 7% from $200 to $399.99 and 6% at $400 or more.';
export const tradeFees =
  'Trades cost $4.99 per person. For a trade with cash, the person who starts the trade pays an extra 3% of the cash amount. The seller fee also applies to the cash sale.';
export const dealGuide = [saleSteps, sellerSteps, sellerFees, tradeFees].join('\n\n');
