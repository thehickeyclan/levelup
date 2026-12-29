import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/market/trade/[id]/route';
import { GET } from '@/app/api/market/orders/[id]/route';
import { POST } from '@/app/api/admin/market/[orderId]/payout/route';
import { calcMarketFees } from './fees';

// Synthetic rows only. Apply the actual filters emitted by each handler.
type Row = Record<string, unknown>;
let rows: Record<string, Row[]>, viewer: string, payment: Row;
const db = {
  auth: { getUser: async () => ({ data: { user: { id: viewer } } }) },
  from(table: string) {
    let result = rows[table],
      patch: Row | undefined;
    return {
      select() {
        return this;
      },
      eq(k: string, v: unknown) {
        result = result.filter((r) => r[k] === v);
        return this;
      },
      is(k: string, v: unknown) {
        return this.eq(k, v);
      },
      in(k: string, v: unknown[]) {
        result = result.filter((r) => v.includes(r[k]));
        return this;
      },
      update(change: Row) {
        patch = change;
        return this;
      },
      limit(n: number) {
        return { data: result.slice(0, n) };
      },
      single() {
        return this.maybeSingle();
      },
      maybeSingle() {
        if (result.length !== 1) return { data: null, error: result.length > 1 };
        if (patch) Object.assign(result[0], patch);
        return { data: { ...result[0] } };
      },
    };
  },
};
vi.mock('@/lib/market/auth', () => ({
  requireMarketUser: async () => ({ user: { id: viewer }, tenant: { slug: 'guild' }, supabase: db }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => db }));
vi.mock('@/config/tenants', () => ({ getTenantByDomain: () => ({ slug: 'guild' }) }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/market/verify-trade-fees', () => ({ verifyTradeFees: async () => 'clear' }));
vi.mock('@/lib/market/trade-lifecycle', () => ({}));
vi.mock('@/lib/notifications', () => ({}));
vi.mock('@/lib/market/market-value', () => ({}));
vi.mock('@/lib/stripe/webhooks', () => ({
  getStripeInstance: () => ({ paymentIntents: { retrieve: async () => payment } }),
}));

const url = 'https://example.test',
  tenant_slug = 'guild';
const { feeCents, payoutCents } = calcMarketFees(10000);
const due = payoutCents + 500;
beforeEach(() => {
  viewer = 'admin';
  payment = {
    status: 'succeeded',
    currency: 'usd',
    amount_received: 10500,
    metadata: { market_order_id: 'o', tenant_slug },
    latest_charge: { disputed: false, amount_refunded: 0 },
  };
  rows = {
    users: [
      { id: 'admin', role: 'admin' },
      { id: 'seller', role: 'parent' },
    ],
    youth_wrestlers: [],
    guild_threads: [],
    guild_message_reports: [],
    market_orders: [
      {
        tenant_slug,
        id: 'o',
        listing_id: 'pair',
        seller_id: 'seller',
        buyer_id: 'buyer',
        shipping_address: { line1: 'fixture street' },
        status: 'completed',
        stripe_payment_intent_id: 'pi',
        amount_cents: 10000,
        shipping_cents: 500,
        platform_fee_cents: feeCents,
        seller_payout_cents: payoutCents,
        seller_paid_at: null,
        payout_recipient_id: 'seller',
        created_at: '2026-12-27T12:00:00Z',
        delivered_at: '2026-12-28',
      },
    ],
    market_offers: [
      {
        tenant_slug,
        accepted_order_id: 'o',
        accepted_trade_id: 't',
        status: 'accepted',
        offer_type: 'cash_and_trade',
      },
    ],
    market_trades: [
      {
        tenant_slug,
        id: 't',
        receiver_listing_id: 'pair',
        boot_amount_cents: 10000,
        status: 'shipping',
        revision: 0,
        initiator_id: 'buyer',
        receiver_id: 'seller',
        initiator_fee_paid: true,
        receiver_fee_paid: true,
        fulfillment: {},
      },
    ],
  };
});
const request = (body: Row) => new NextRequest(url, { method: 'POST', body: JSON.stringify(body) });
async function trade(user: string, revision: number, change: Row) {
  viewer = user;
  return (await PATCH(request({ revision, ...change }), { params: Promise.resolve({ id: 't' }) })).status;
}
const payout = async (body: Row = { verifyOnly: true }) =>
  (await POST(request({ amountCents: due, ...body }), { params: Promise.resolve({ orderId: 'o' }) })).status;
const track = { action: 'track', carrier: 'UPS', tracking: 'ABC1234567' },
  received = { action: 'received' };
it('binds shipments to the signed-in side, rejects replays and requires both receipts before recording one payment', async () => {
  expect(await trade('stranger', 0, track)).toBe(409);
  expect(await trade('buyer', 0, { ...track, side: 'receiver' })).toBe(200);
  expect(await trade('buyer', 1, received)).toBe(409);
  expect(await trade('seller', 0, received)).toBe(409);
  expect(await trade('seller', 1, { ...track, tracking: 'ZZZ1234567' })).toBe(200);
  expect(await trade('buyer', 2, received)).toBe(200);
  expect(rows.market_trades[0].status).toBe('shipping');
  viewer = 'admin';
  expect(await payout()).toBe(409);
  expect(await trade('seller', 3, received)).toBe(200);
  expect(rows.market_trades[0].status).toBe('completed');
  expect(await payout()).toBe(403);
  viewer = 'admin';
  expect(await payout()).toBe(200);
  expect(rows.market_orders[0].seller_paid_at).toBeNull();
  const log = { method: 'venmo', reference: 'test-only' };
  expect(await payout(log)).toBe(200);
  expect(await payout(log)).toBe(409);
});
it('prevents shipping on unpaid trades and freezes updates on a reported issue', async () => {
  rows.market_trades[0].receiver_fee_paid = false;
  expect(await trade('buyer', 0, track)).toBe(409);
  rows.market_trades[0].receiver_fee_paid = true;
  expect(await trade('buyer', 0, { action: 'issue', reason: 'Wrong pair' })).toBe(200);
  expect(await trade('seller', 1, track)).toBe(409);
});
it('rejects legacy completion without two receipts', async () => {
  rows.market_trades[0].status = 'completed';
  expect(await payout()).toBe(409);
});
it('blocks a wrong recipient, wrong payment, open report, dispute and partial refund on ordinary orders', async () => {
  rows.market_offers = [];
  expect(await payout()).toBe(200);
  expect(await payout({ amountCents: 1, verifyOnly: true })).toBe(409);
  rows.market_orders[0].payout_recipient_id = 'someone-else';
  expect(await payout()).toBe(409);
  rows.market_orders[0].payout_recipient_id = 'seller';
  const valid = payment;
  for (const change of [
    { metadata: {} },
    { amount_received: 1 },
    { latest_charge: { disputed: true } },
    { latest_charge: { amount_refunded: 1 } },
  ]) {
    payment = { ...valid, ...change };
    expect(await payout()).toBe(409);
  }
  payment = valid;
  rows.guild_threads = [{ tenant_slug, thread_type: 'dispute', order_id: 'o', id: 'thread' }];
  rows.guild_message_reports = [{ thread_id: 'thread', reason: 'marketplace_dispute', status: 'open' }];
  expect(await payout()).toBe(409);
});
it('limits the sale destination to the shipping seller during fulfillment', async () => {
  rows.market_offers = [];
  const read = () => GET(new NextRequest(url), { params: Promise.resolve({ id: 'o' }) });
  for (const status of ['pending_payment', 'paid', 'shipped', 'completed', 'disputed', 'refunded']) {
    rows.market_orders[0].status = status;
    viewer = 'stranger';
    expect((await read()).status).toBe(404);
    for (const role of ['seller', 'buyer']) {
      viewer = role;
      const res = await read();
      expect(res.status).toBe(200);
      expect((await res.text()).includes('fixture street')).toBe(
        role === 'seller' && ['paid', 'shipped'].includes(status),
      );
    }
  }
});
it('keeps the cancelled order readable when its linked offer expires', async () => {
  rows.market_orders[0].status = 'cancelled';
  rows.market_offers[0].status = 'expired';
  viewer = 'seller';
  const result = await GET(new NextRequest(url), { params: Promise.resolve({ id: 'o' }) });
  expect(result.status).toBe(200);
  expect((await result.json()).order).toMatchObject({
    can_add_tracking: false,
    can_mark_received: false,
    payout_status: 'na',
  });
});
