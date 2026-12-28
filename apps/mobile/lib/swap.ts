import { trackingId, normalizeCarrier, type MarketShippingCarrier } from './market-shipping';
export type Side = 'initiator' | 'receiver';
export type Leg = { carrier: MarketShippingCarrier; tracking: string; added: string; received?: string };
export type Delivery = Partial<Record<Side, Leg>> & {
  issue?: { side: Side; opened: string; reason: string };
};
export const reasons = ['Missing shipment', 'Wrong pair', 'Condition problem', 'Other issue'] as const;
export const opposite = (side: Side): Side => (side === 'initiator' ? 'receiver' : 'initiator');
export function swapLabel(status: string, d: Delivery) {
  if (status === 'disputed') return 'Issue reported · Shipping paused';
  if (status === 'completed')
    return d.initiator?.received && d.receiver?.received
      ? 'Trade complete · Both pairs received'
      : 'Past trade · Contact support for manual review';
  return d.initiator?.received || d.receiver?.received
    ? 'One pair received'
    : d.initiator && d.receiver
      ? 'Both tracking numbers added'
      : d.initiator || d.receiver
        ? 'One tracking number added'
        : 'Payments received · Check shipping details';
}
export function progressSwap(d: Delivery, side: Side, body: Record<string, unknown>, now: string) {
  const next = { ...d },
    from = opposite(side),
    incoming = d[from];
  if (d.issue) throw Error('Contact support about the open issue.');
  if (body.action === 'track') {
    const tracking = trackingId(body.tracking)?.toUpperCase();
    const carrier = normalizeCarrier(typeof body.carrier === 'string' ? body.carrier : '');
    if (!tracking || carrier === 'other' || tracking === incoming?.tracking || d[side])
      throw Error('Check the carrier and tracking number.');
    next[side] = { carrier, tracking, added: now };
  } else if (body.action === 'received' && incoming && !incoming.received) {
    next[from] = { ...incoming, received: now };
  } else if (body.action === 'issue' && reasons.some((r) => r === body.reason)) {
    next.issue = { side, opened: now, reason: String(body.reason) };
  } else throw Error('Refresh to see the latest trade status.');
  return {
    fulfillment: next,
    status: next.issue
      ? 'disputed'
      : next.initiator?.received && next.receiver?.received
        ? 'completed'
        : 'shipping',
  };
}
