import { requestedSize } from '@/apps/mobile/lib/market-intent';
import type Stripe from 'stripe';
import type { ShippingAddress } from './shipping';

export function paymentMatches(session: Stripe.Checkout.Session, id: string | null, cents: number) {
  return (
    !!id &&
    session.id === id &&
    session.mode === 'payment' &&
    session.payment_status === 'paid' &&
    session.currency === 'usd' &&
    cents > 0 &&
    session.amount_total === cents
  );
}

export function shippingDestination(session: Stripe.Checkout.Session): ShippingAddress | null {
  // Stripe changed the location of shipping_details. Billing is never a shipping fallback.
  type Details = { name?: string | null; address?: Stripe.Address | null };
  const raw = session as unknown as {
    shipping_details?: Details | null;
    collected_information?: { shipping_details?: Details | null };
  };
  const shipping = raw.collected_information?.shipping_details ?? raw.shipping_details;
  const a = shipping?.address;
  if (!shipping?.name || !a?.line1 || !a.city || !a.state || !a.postal_code || a.country !== 'US')
    return null;
  return {
    name: shipping.name,
    line1: a.line1,
    line2: a.line2 ?? undefined,
    city: a.city,
    state: a.state,
    zip: a.postal_code,
  };
}

export function orderAmountLabel(status: string, cents: number, buyer: boolean) {
  const money = '$' + (cents / 100).toFixed(2);
  if (status === 'cancelled') return 'Canceled';
  if (status === 'refunded') return buyer ? money + ' refunded' : 'Refunded';
  if (status === 'disputed') return 'On hold';
  if (!buyer) return money + ' payout';
  return money + (['paid', 'shipped', 'delivered', 'completed'].includes(status) ? ' paid' : ' due');
}

export function checkoutReturn(id: string, order?: string | null, size?: string | null) {
  const params = new URLSearchParams();
  if (order && /^[a-zA-Z0-9-]{1,64}$/.test(order)) params.set('order', order);
  else if (size && /^\d{1,2}(\.5)?$/.test(size)) params.set('size', size);
  return '/market/listing/' + id + '/checkout' + (params.size ? '?' + params : '');
}

export function offerReturn(id: string, trade: unknown, size: unknown) {
  const query = new URLSearchParams();
  const preferred = requestedSize(size);
  if (trade === '1') query.set('trade', '1');
  if (preferred) query.set('size', String(preferred));
  return '/market/listing/' + id + '/offer' + (query.size ? '?' + query : '');
}

export const offerSize = (text?: string | null) =>
  Number(/^US men's size (\d+(?:\.\d+)?)\b/.exec(text ?? '')?.[1]) || null;
export function sizeNote(size: number | null, note?: string | null) {
  // Size is part of the agreed terms, visible to both sides even on older clients.
  const clean = note?.trim().replace(/^US men's size [^\n]+\n?/, '') ?? '';
  return [size ? "US men's size " + size : '', clean].filter(Boolean).join('\n') || null;
}
