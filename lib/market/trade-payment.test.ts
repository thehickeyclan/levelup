import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { POST } from '@/app/api/market/webhook/route';
import { calcMarketTradeFees } from './fees';

// Only the Stripe signature boundary and storage are simulated. Run the
// deployed route's filters, payment matching and transitions on synthetic rows.
type Row = Record<string, unknown>;
const notify = vi.hoisted(() => vi.fn());
vi.mock('@/lib/notifications', () => ({ createNotification: notify }));
vi.mock('@/lib/guild-messaging', () => ({ findOrCreateThread: vi.fn() }));
vi.mock('@/lib/twilio', () => ({ sendSms: vi.fn(), normalizePhone: () => null }));
vi.mock('@/lib/market/notify-listing-followers', () => ({ notifyListingFollowers: vi.fn() }));
vi.mock('@/config/tenants', () => ({ getTenantByDomain: () => ({ slug: 'guild' }) }));
vi.mock('next/headers', () => ({ headers: () => new Headers() }));
vi.mock('@/lib/stripe/webhooks', () => ({
  getStripeInstance: () => ({
    checkout: {
      sessions: {
        retrieve: async (id: string) => {
          if (outage) throw Error('Temporary provider timeout');
          const fee = payment(id);
          return {
            ...fee,
            payment_intent: {
              currency: 'usd',
              amount_received: fee.amount_total,
              status: 'succeeded',
              latest_charge: { disputed: false, amount_refunded: refunded === id ? 100 : 0 },
            },
          };
        },
        list: async () => ({ data: [payment('a')] }),
      },
    },
    webhooks: { constructEvent: (raw: string) => JSON.parse(raw) },
    paymentIntents: {
      retrieve: () => ({
        status: 'succeeded',
        currency: 'usd',
        amount_received: 2000,
        latest_charge: { disputed: false, amount_refunded: 0 },
      }),
    },
  }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }));
let refunded: string, outage: boolean;
let swap: Row, order: Row, listing: Row, offer: Row, failNext: boolean;
const db = {
  from(table: string) {
    const row = (
      { market_trades: swap, market_orders: order, market_listings: listing, market_offers: offer } as Record<
        string,
        Row
      >
    )[table];
    const matches: (() => boolean)[] = [];
    let change: Row = {};
    return {
      select() {
        return this;
      },
      eq(k: string, v: unknown) {
        matches.push(() => row[k] === v);
        return this;
      },
      in(k: string, v: unknown[]) {
        matches.push(() => v.includes(row[k]));
        return this;
      },
      update(v: Row) {
        change = v;
        return this;
      },
      order() {
        return this;
      },
      limit() {
        return { data: [] };
      },
      single() {
        return this.maybeSingle();
      },
      maybeSingle(): { data: Row | null; error?: boolean } {
        if (!row || !matches.every((test) => test())) return { data: null };
        if (change.status === 'shipping' && failNext) {
          failNext = false;
          return { data: null, error: true };
        }
        Object.assign(row, change);
        return { data: { ...row } };
      },
      then(done: (value: unknown) => void) {
        done(this.maybeSingle());
      },
    };
  },
};
beforeEach(() => {
  vi.stubEnv('MARKET_STRIPE_WEBHOOK_SECRET', 'test-only');
  notify.mockClear();
  refunded = '';
  outage = false;
  failNext = false;
  const tenant_slug = 'guild';
  swap = {
    id: 't',
    tenant_slug,
    status: 'fees_pending',
    initiator_id: 'a',
    receiver_id: 'b',
    initiator_listing_id: 'x',
    receiver_listing_id: 'y',
    initiator_stripe_session_id: 'a',
    receiver_stripe_session_id: 'b',
    initiator_fee_paid: false,
    receiver_fee_paid: false,
    boot_amount_cents: 0,
    fulfillment: {},
  };
  order = {
    id: 'o',
    tenant_slug,
    listing_id: 'y',
    buyer_id: 'a',
    seller_id: 'b',
    status: 'pending_payment',
    stripe_checkout_session_id: 'cash',
    amount_cents: 2000,
    shipping_cents: 0,
    created_at: '2026-12-28T12:00:00Z',
    shipping_address: { name: 'Test', line1: 'Fixture', city: 'Town', state: 'NC', zip: '00000' },
  };
  listing = {
    id: 'y',
    tenant_slug,
    status: 'active',
    seller_id: 'b',
    locked_buyer_id: 'a',
    locked_at: order.created_at,
  };
  offer = {
    tenant_slug,
    accepted_order_id: 'o',
    status: 'accepted',
    offer_type: 'cash_and_trade',
    accepted_trade_id: 't',
  };
});
afterEach(() => vi.unstubAllEnvs());
function payment(id: string) {
  const cash = id === 'cash';
  const metadata = cash
    ? { market_checkout: 'true', market_order_id: 'o', listing_id: 'y', buyer_id: 'a', seller_id: 'b' }
    : {
        market_trade_fee: 'true',
        trade_id: 't',
        payer_id: id,
        payer_side: id === 'a' ? 'initiator' : 'receiver',
      };
  const amount_total = cash
    ? 2000
    : calcMarketTradeFees({ bootAmountCents: Number(swap.boot_amount_cents), paysBootFee: id === 'a' })
        .totalFeeCents;
  return {
    id,
    payment_status: 'paid',
    mode: 'payment',
    currency: 'usd',
    amount_total,
    payment_intent: 'pi',
    metadata: { app: 'guild-market', tenant_slug: 'guild', ...metadata },
  };
}
async function pay(id: string, changes: Row = {}) {
  const session = { ...payment(id), ...changes };
  const response = await POST(
    new NextRequest('https://example.test', {
      method: 'POST',
      headers: { 'stripe-signature': 'fixture' },
      body: JSON.stringify({ type: 'checkout.session.completed', data: { object: session } }),
    }),
  );
  return response.status;
}
it('separates fees from delivery and retries interrupted transitions once', async () => {
  expect(await pay('a', { payment_status: 'unpaid' })).toBe(200);
  expect(swap.initiator_fee_paid).toBe(false);
  expect(await pay('a', { amount_total: 1 })).toBe(503);
  expect(await pay('a')).toBe(200);
  expect(swap.status).toBe('fees_pending');
  failNext = true;
  expect(await pay('b')).toBe(503);
  expect(await pay('b')).toBe(200);
  expect(await pay('a')).toBe(200);
  expect(swap.status).toBe('shipping');
  expect(swap.fulfillment).toEqual({});
  expect(notify).toHaveBeenCalledTimes(2);
  swap.status = 'disputed';
  expect(await pay('b')).toBe(200);
  expect(swap.status).toBe('disputed');
});
it('requires cash as well as both fees and tolerates a retry after recording payment', async () => {
  swap.boot_amount_cents = 2000;
  expect(await pay('b')).toBe(200);
  expect(await pay('a')).toBe(200);
  expect(swap.status).toBe('fees_pending');
  failNext = true;
  expect(await pay('cash')).toBe(503);
  expect(order.status).toBe('paid');
  expect(await pay('cash')).toBe(200);
  expect(await pay('cash')).toBe(200);
  expect(swap.status).toBe('shipping');
  expect(notify).toHaveBeenCalledTimes(2);
  swap.status = 'completed';
  expect(await pay('cash')).toBe(200);
  expect(swap.status).toBe('completed');
  expect(notify).toHaveBeenCalledTimes(2);
});

it('holds a refunded first fee and retries provider outages without shipping', async () => {
  await pay('a');
  outage = true;
  expect(await pay('b')).toBe(503);
  expect(swap.status).toBe('fees_pending');
  outage = false;
  refunded = 'a';
  expect(await pay('b')).toBe(200);
  expect(swap.status).toBe('disputed');
  expect(notify).not.toHaveBeenCalled();
});
it('holds the exact trade for a later standalone fee dispute', async () => {
  await pay('a');
  await pay('b');
  const report = () =>
    POST(
      new NextRequest('https://example.test', {
        method: 'POST',
        headers: { 'stripe-signature': 'fixture' },
        body: JSON.stringify({
          type: 'charge.dispute.created',
          data: { object: { payment_intent: 'pi_a' } },
        }),
      }),
    );
  swap.initiator_stripe_session_id = 'other';
  expect((await report()).status).toBe(200);
  expect(swap.status).toBe('shipping');
  swap.initiator_stripe_session_id = 'a';
  expect((await report()).status).toBe(200);
  expect(swap.status).toBe('disputed');
  await pay('b');
  expect(swap.status).toBe('disputed');
});
it.each(['already held', 'fee reversed'])(
  'preserves cash on a %s trade and tolerates replay',
  async (reason) => {
    swap.boot_amount_cents = 2000;
    await pay('a');
    await pay('b');
    if (reason === 'already held') swap.status = 'disputed';
    else refunded = 'a';
    expect(await pay('cash')).toBe(200);
    expect(order).toMatchObject({ stripe_payment_intent_id: 'pi', status: 'disputed' });
    expect(await pay('cash')).toBe(200);
    expect(order.status).toBe('disputed');
    expect(notify).not.toHaveBeenCalled();
  },
);
it('does not interrupt the cancellation that refunded both fees before cash was paid', async () => {
  swap.boot_amount_cents = 2000;
  await pay('a');
  await pay('b');
  order.status = 'cancelled';
  offer.status = 'expired';
  refunded = 'a';
  const result = await POST(
    new NextRequest('https://example.test', {
      method: 'POST',
      headers: { 'stripe-signature': 'fixture' },
      body: JSON.stringify({
        type: 'charge.refunded',
        data: { object: { payment_intent: 'pi_a', refunded: true } },
      }),
    }),
  );
  expect(result.status).toBe(200);
  expect(await pay('a')).toBe(200);
  expect(swap.status).toBe('fees_pending');
  expect(order.status).toBe('cancelled');
  expect(notify).not.toHaveBeenCalled();
});
