import { stripeSandbox } from '../../stripe/sandbox';
import { describe, it, expect, vi } from 'vitest';
import type Stripe from 'stripe';
import { inspect, shippingDeadline, inspectionMs, type ExchangeSale, type ParcelScan } from './inspection';
import { buyTestLabel, settleTestSale, testShippingOptions } from './settlement';
import { testPostage } from './postage';

const paidAt = Date.parse('2026-12-24T23:00:00Z');
const shipBy = shippingDeadline(paidAt, new Set(['2026-12-25']));
const deliveredAt = Date.parse('2026-12-29T17:25:00Z');
const now = deliveredAt + inspectionMs;
const order: ExchangeSale = {
  id: 'order',
  paymentIntent: 'pi_1',
  buyerId: 'buyer',
  sellerId: 'seller',
  recipientId: 'guardian',
  shipment: 'shp_1',
  account: 'acct_1',
  price: 11500,
  shipping: 800,
  paidAt,
  shipBy,
  status: 'paid',
  disputed: false,
};
const scan: ParcelScan = { shipment: 'shp_1', tracking: 'TEST', status: 'delivered', deliveredAt };
const fixture = () => {
  let locked = false;
  const store = {
    claim: vi.fn(async () => {
      if (locked) return false;
      locked = true;
      return true;
    }),
    finish: vi.fn(),
  };
  const pi = {
    id: 'pi_1',
    currency: 'usd',
    status: 'succeeded',
    livemode: false,
    amount_received: 12300,
    latest_charge: { id: 'ch_1', paid: true, disputed: false, amount_refunded: 0 },
    metadata: {
      buyer_id: 'buyer',
      seller_id: 'seller',
      tenant_slug: 'guild',
      market_order_id: 'order',
      fulfillment: 'prepaid',
      shipment_id: 'shp_1',
      rate_id: 'rate',
    },
  };
  const transfer = vi.fn(async () => ({ id: 'tr_1' }));
  const refund = vi.fn(async () => ({ id: 're_1', status: 'succeeded' }));
  const stripe = stripeSandbox('sk_test_fixture');
  Object.assign(stripe, {
    paymentIntents: { retrieve: async () => pi },
    accounts: {
      retrieve: async () => ({
        id: 'acct_1',
        metadata: { market_recipient_id: 'guardian' },
        capabilities: { transfers: 'active' },
        payouts_enabled: true,
      }),
    },
    transfers: { create: transfer },
    refunds: { create: refund },
  });
  return { store, pi, transfer, refund, stripe };
};
describe('Carrier-confirmed exchange', () => {
  it('rejects unknown clients before retrieving a payment', async () => {
    const retrieve = vi.fn();
    const client = { paymentIntents: { retrieve } } as unknown as Stripe;
    await expect(settleTestSale(client, fixture().store, order, scan, now)).rejects.toThrow(/test client/);
    expect(retrieve).not.toHaveBeenCalled();
  });
  it('allows two full business days, respecting holidays, weekends and New York daylight time', () => {
    expect(new Date(shipBy).toISOString()).toBe('2026-12-30T05:00:00.000Z');
    expect(new Date(shippingDeadline(Date.parse('2026-03-06T23:00Z'), new Set())).toISOString()).toBe(
      '2026-03-11T04:00:00.000Z',
    );
  });
  it('only refunds a confirmed unused label, never a delayed tracking feed', async () => {
    const { store, refund, stripe, transfer } = fixture();
    const unused: ParcelScan = { ...scan, status: 'pre_transit', deliveredAt: undefined };
    expect(inspect(order, unused, shipBy - 1).action).toBe('hold');
    expect(inspect(order, { ...unused, status: 'unknown' }, shipBy).action).toBe('hold');
    expect(inspect({ ...order, status: 'shipped' }, unused, shipBy).action).toBe('hold');
    await settleTestSale(stripe, store, order, unused, shipBy);
    expect(refund).toHaveBeenCalledWith(expect.objectContaining({ amount: 12300 }), expect.anything());
    expect(transfer).not.toHaveBeenCalled();
  });
  it('requires a carrier delivery and gives 48 hours unless the buyer accepts', () => {
    expect(inspect(order, scan, now - 1)).toEqual({ action: 'inspect', until: now });
    expect(inspect({ ...order, accepted: { buyerId: 'seller', at: now - 2 } }, scan, now - 1).action).toBe(
      'inspect',
    );
    expect(inspect({ ...order, accepted: { buyerId: 'buyer', at: now - 2 } }, scan, now - 1).action).toBe(
      'release',
    );
    for (const altered of [{ shipment: 'shp_other' }, { deliveredAt: now + 1 }, { deliveredAt: paidAt - 1 }])
      expect(inspect(order, { ...scan, ...altered }, now).action).toBe('hold');
    for (const altered of [{ disputed: true }, { settlementId: 'tr_1' }])
      expect(inspect({ ...order, ...altered }, scan, now).action).toBe('hold');
  });
  it('settles once without reimbursing a prepaid label twice', async () => {
    const { store, transfer, stripe } = fixture();
    await Promise.all([1, 2].map(() => settleTestSale(stripe, store, order, scan, now)));
    expect(transfer).toHaveBeenCalledTimes(1);
    expect(transfer).toHaveBeenCalledWith(
      expect.objectContaining({ amount: 10580, destination: 'acct_1', source_transaction: 'ch_1' }),
      { idempotencyKey: 'guild-market-release-order' },
    );
    expect(store.finish).toHaveBeenCalledWith('order', 'release', 'tr_1');
  });
  it.each(['live', 'refunded', 'wrong account', 'legacy', 'disputed'])(
    'blocks %s before settlement',
    async (reason) => {
      const { store, transfer, stripe, pi } = fixture();
      if (reason === 'live') pi.livemode = true;
      if (reason === 'refunded') pi.latest_charge.amount_refunded = 1;
      if (reason === 'disputed') pi.latest_charge.disputed = true;
      if (reason === 'legacy') pi.metadata.fulfillment = '';
      await expect(
        settleTestSale(
          stripe,
          store,
          { ...order, recipientId: reason === 'wrong account' ? 'wrong' : 'guardian' },
          scan,
          now,
        ),
      ).rejects.toThrow();
      expect(transfer).not.toHaveBeenCalled();
      expect(store.claim).not.toHaveBeenCalled();
    },
  );
  it('offers prepaid only for a matching quote and includes postage once for self shipping', () => {
    const q = { order: order.id, cents: 800, shipment: order.shipment, rate: 'rate' };
    const options = (quote?: typeof q) => testShippingOptions(order.id, order.price, order.shipping, quote);
    expect(options(q).map((x) => [x.metadata.fulfillment, x.payout])).toEqual([
      ['prepaid', 10580],
      ['self', 11380],
    ]);
    for (const quote of [undefined, { ...q, cents: 900 }, { ...q, order: 'other' }]) {
      expect(options(quote).map((x) => x.metadata.fulfillment)).toEqual(['self']);
    }
  });
  it('blocks self shipping, changed rates and disputes before any postage request', async () => {
    const { stripe, pi } = fixture();
    const request = vi.fn();
    const provider = testPostage('EZTK_fixture', request);
    const q = { order: order.id, cents: 800, shipment: order.shipment, rate: 'rate' };
    await expect(buyTestLabel(stripe, { ...order, disputed: true }, provider, q, paidAt)).rejects.toThrow();
    await expect(buyTestLabel(stripe, order, provider, { ...q, rate: 'other' }, paidAt)).rejects.toThrow();
    pi.metadata.fulfillment = 'self';
    await expect(buyTestLabel(stripe, order, provider, q, paidAt)).rejects.toThrow();
    expect(request).not.toHaveBeenCalled();
  });
  it('quotes matching postage, buys once, reuses the label, verifies carrier delivery', async () => {
    const base = {
      id: 'shp_1',
      mode: 'test',
      reference: 'order',
      rates: [{ id: 'rate', carrier: 'USPS', currency: 'USD', rate: '8.00' }],
    };
    const bought = {
      ...base,
      tracking_code: 'TEST',
      postage_label: { label_url: 'https://example.invalid/test' },
      tracker: {
        tracking_code: 'TEST',
        shipment_id: 'shp_1',
        status: 'delivered',
        tracking_details: [{ status: 'delivered', datetime: new Date(deliveredAt).toISOString() }],
      },
    };
    const replies = [base, base, bought, bought, bought, base];
    const api = vi.fn(async () => Response.json(replies.shift()));
    expect(() => testPostage('live', api)).toThrow();
    const provider = testPostage('EZTK_fixture', api);
    const addr = { name: 'Example', line1: 'Test', city: 'Test', state: 'NC', zip: '00000' };
    const parcel = { length: 14, width: 9, height: 5, weight: 32 };
    const quote = await provider.quote('order', addr, addr, parcel, 800);
    const { stripe, store, transfer } = fixture();
    const label = await buyTestLabel(stripe, order, provider, quote, paidAt);
    expect(await provider.label(quote)).toEqual(label);
    const delivery = await provider.scan('order', quote.shipment);
    expect(delivery).toEqual(scan);
    await settleTestSale(stripe, store, order, delivery, now);
    expect(transfer).toHaveBeenCalledWith(expect.objectContaining({ amount: 10580 }), expect.anything());
    expect(api.mock.calls.filter((c) => String(c[0]).endsWith('/buy'))).toHaveLength(1);
    await expect(provider.quote('order', addr, addr, parcel, 100)).rejects.toThrow(/Requote/);
  });
});
