import { dollars } from './market-stories';
import { earnings, totals } from './market-guide';
import { calcMarketFees } from './market-fees';
export type Revision = { seller: boolean; amount: number; at: string };
export type Deal = {
  id: string;
  version: string;
  amount: number;
  expires: string;
  status: string;
  ask: number | null;
  shipping: number;
  note: string | null;
  trade: string | null;
  shoe: string;
  seller: boolean;
  history: Revision[];
  counter: boolean;
  order: string | null;
  swap: string | null;
};
export function negotiation(d: Deal, now = Date.now()) {
  const pending = d.status === 'pending',
    expired = pending && Date.parse(d.expires) <= now;
  const lastSeller = d.history.length % 2 === 1;
  const turn = pending && !expired && lastSeller !== d.seller;
  const price = d.amount ? dollars(d.amount) : '';
  const title =
    (d.history.length ? 'Counteroffer' : 'Offer') +
    ' · ' +
    (d.trade ? 'Trade' + (price ? ' + ' : '') : '') +
    price;
  const subtitle = expired
    ? 'Expired'
    : pending
      ? (turn ? 'Your turn' : 'Waiting for ' + (d.seller ? 'buyer' : 'seller')) +
        ' · Expires ' +
        new Date(d.expires).toLocaleString()
      : d.status;
  return { turn, title, subtitle };
}
export function quote(d: Deal, amount = d.amount) {
  const { fee, total, postage } = totals(amount, d.shipping, !!d.trade);
  return [
    amount ? 'Buyer pays seller ' + dollars(amount) + ' + ' + dollars(postage) + ' shipping.' : '',
    d.trade ? 'Buyer trade fee ' + dollars(fee) + ' · Seller trade fee $4.99. Each buys postage.' : '',
    amount && d.seller
      ? earnings(amount, postage) + (d.trade ? ' before the separate trade fee.' : '')
      : amount && d.trade
        ? 'Seller fee ' + dollars(calcMarketFees(amount).feeCents) + '.'
        : '',
    'Buyer total ' + dollars(total) + '.',
    d.swap || d.trade
      ? 'Pay fees first. Complete all payments within 72 hours.'
      : 'Pay within 24 hours of acceptance.',
  ]
    .filter(Boolean)
    .join(' ');
}
