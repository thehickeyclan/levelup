import { calcMarketFees } from '../fees';

export const inspectionMs = 48 * 60 * 60 * 1000;
const eastern = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Through the end of the second business day, even over the DST weekend.
// Supply carrier closures as YYYY-MM-DD dates in the same calendar.
export function shippingDeadline(paidAt: number, closures: ReadonlySet<string>) {
  if (!Number.isFinite(paidAt)) throw Error('Invalid payment date');
  const local = (ms: number) => {
    const parts = eastern.formatToParts(ms);
    const get = (key: string) => Number(parts.find((p) => p.type === key)?.value);
    return Date.UTC(get('year'), get('month') - 1, get('day'));
  };
  const date = new Date(local(paidAt));
  let days = 0;
  while (days < 2) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (![0, 6].includes(date.getUTCDay()) && !closures.has(date.toISOString().slice(0, 10))) days++;
  }
  const next = date.getTime() + 86400000;
  // Midnight in New York occurs at 04:00 or 05:00 UTC.
  return next + (local(next + 4 * 3600000) === next ? 4 : 5) * 3600000;
}

export type ExchangeSale = {
  id: string;
  paymentIntent: string;
  buyerId: string;
  sellerId: string;
  recipientId: string;
  account: string;
  price: number;
  shipping: number;
  paidAt: number;
  shipBy: number;
  shipment: string;
  status: 'paid' | 'shipped' | 'delivered' | 'disputed' | 'completed' | 'refunded';
  // Recorded by the server from the authenticated buyer action.
  accepted?: { buyerId: string; at: number };
  disputed: boolean;
  settlementId?: string;
};
export type ParcelScan = {
  shipment: string;
  tracking: string;
  status: 'pre_transit' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'unknown';
  deliveredAt?: number;
};
export type Decision =
  | { action: 'hold' }
  | { action: 'refund' }
  | { action: 'in_transit' }
  | { action: 'inspect'; until: number }
  | { action: 'release'; cents: number };

export function inspect(sale: ExchangeSale, scan: ParcelScan, now: number): Decision {
  const hold = { action: 'hold' } as const;
  if (
    sale.disputed !== false ||
    sale.settlementId ||
    !['paid', 'shipped', 'delivered'].includes(sale.status) ||
    !sale.shipment ||
    sale.shipment !== scan.shipment ||
    !scan.tracking ||
    !Number.isFinite(now) ||
    !Number.isFinite(sale.paidAt) ||
    sale.paidAt > now ||
    !Number.isFinite(sale.shipBy) ||
    sale.shipBy <= sale.paidAt ||
    !Number.isSafeInteger(sale.price) ||
    sale.price < 100 ||
    !Number.isSafeInteger(sale.shipping) ||
    sale.shipping < 0 ||
    !Number.isSafeInteger(sale.price + sale.shipping)
  )
    return hold;
  if (scan.status === 'pre_transit' && sale.status === 'paid' && now >= sale.shipBy)
    return { action: 'refund' };
  if (scan.status === 'in_transit' || scan.status === 'out_for_delivery')
    return sale.status === 'delivered' ? hold : { action: 'in_transit' };
  const delivered = scan.deliveredAt;
  if (
    scan.status !== 'delivered' ||
    !delivered ||
    !Number.isFinite(delivered) ||
    delivered < sale.paidAt ||
    delivered > now
  )
    return hold;
  const until = delivered + inspectionMs;
  const approved =
    sale.accepted &&
    sale.accepted.buyerId === sale.buyerId &&
    sale.accepted.at >= delivered &&
    sale.accepted.at <= now;
  if (!approved && now < until) return { action: 'inspect', until };
  // Prepaid-label orders only. Postage already bought from the shipping amount.
  return { action: 'release', cents: calcMarketFees(sale.price).payoutCents };
}
