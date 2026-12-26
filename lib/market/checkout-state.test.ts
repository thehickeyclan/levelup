import { describe, expect, it, vi } from 'vitest';
import type Stripe from 'stripe';
import {
  checkoutReturn,
  offerSize,
  orderAmountLabel,
  paymentMatches,
  shippingDestination,
  sizeNote,
} from './checkout-state';
import { legacySessionFor, type HeldOrder } from './reservation';
vi.mock('./seller', () => ({}));

const order = {
  id: 'order',
  stripe_checkout_session_id: 'session',
  tenant_slug: 'guild',
  listing_id: 'pair',
  seller_id: 'seller',
  buyer_id: 'buyer',
  amount_cents: 8000,
  shipping_cents: 1200,
} as HeldOrder;
const paid = {
  id: 'session',
  mode: 'payment',
  payment_status: 'paid',
  amount_total: 9200,
  currency: 'usd',
  metadata: {
    app: 'guild-market',
    market_checkout: 'true',
    market_order_id: 'order',
    tenant_slug: 'guild',
    buyer_id: 'buyer',
    seller_id: 'seller',
    listing_id: 'pair',
  },
} as Stripe.Checkout.Session;
describe('Guild Market checkout', () => {
  it('requires payment for this session and the full total including shipping', () => {
    expect(paymentMatches(paid, 'session', 9200)).toBe(true);
    expect(paymentMatches(paid, null, 9200)).toBe(false);
    expect(paymentMatches(paid, 'session', 8000)).toBe(false);
    for (const patch of [
      { payment_status: 'unpaid' },
      { currency: 'eur' },
      { id: 'other' },
      { mode: 'setup' },
    ])
      expect(paymentMatches({ ...paid, ...patch } as Stripe.Checkout.Session, 'session', 9200)).toBe(false);
  });
  it('keeps old reservations isolated to the original transaction', () => {
    expect(legacySessionFor(order, paid)).toBe(true);
    for (const field of [
      'reservation',
      'tenant_slug',
      'market_order_id',
      'buyer_id',
      'seller_id',
      'listing_id',
    ]) {
      expect(legacySessionFor(order, { ...paid, metadata: { ...paid.metadata, [field]: 'different' } })).toBe(
        false
      );
    }
    expect(legacySessionFor(order, { ...paid, amount_total: 100 })).toBe(false);
    expect(legacySessionFor(order, { ...paid, id: 'different' })).toBe(false);
  });
  it('never substitutes billing information for delivery', () => {
    const details = {
      name: 'Recipient',
      address: { line1: '1 Test St', city: 'Test', state: 'NC', postal_code: '12345', country: 'US' },
    };
    expect(
      shippingDestination({ ...paid, customer_details: details } as unknown as Stripe.Checkout.Session)
    ).toBeNull();
    for (const data of [
      { shipping_details: details },
      { collected_information: { shipping_details: details } },
    ])
      expect(shippingDestination({ ...paid, ...data } as Stripe.Checkout.Session)?.zip).toBe('12345');
  });
  it('preserves the chosen size through login and ignores injected order parameters', () => {
    expect(checkoutReturn('shoe', null, '9.5')).toBe('/market/listing/shoe/checkout?size=9.5');
    expect(checkoutReturn('shoe', 'order-1', '9.5')).toBe('/market/listing/shoe/checkout?order=order-1');
    expect(checkoutReturn('shoe', '1&other=2', '9&other')).toBe('/market/listing/shoe/checkout');
  });
  it('keeps agreed size independent of buyer notes', () => {
    expect(offerSize(sizeNote(9.5, "US men's size 11\nhi"))).toBe(9.5);
    expect(offerSize(sizeNote(null, "US men's size 11"))).toBeNull();
  });
  it('distinguishes amount due, payment, disputes, and seller proceeds', () => {
    expect(orderAmountLabel('pending_payment', 9200, true)).toBe('$92.00 due');
    expect(orderAmountLabel('paid', 9200, true)).toBe('$92.00 paid');
    expect(orderAmountLabel('disputed', 7200, false)).toBe('On hold');
    expect(orderAmountLabel('completed', 7200, false)).toBe('$72.00 payout');
  });
});
