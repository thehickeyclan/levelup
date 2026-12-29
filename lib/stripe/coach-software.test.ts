import { stripeSandbox } from './sandbox';
import { describe, it, expect, vi } from 'vitest';
import type Stripe from 'stripe';
import {
  sessionCheckout,
  firstPaidBooking,
  startMerchant,
  setCollectionPaused,
  type Business,
} from './coach-software';

const business: Business = {
  id: 'gym',
  plan: 'solo',
  account: 'acct_gym',
  customer: 'cus_gym',
  priceId: 'price_1',
};
const booking = { id: 'b1', cents: 6000, business: 'gym', checkout: 'cs_1' };
function fixture() {
  const stripe = stripeSandbox('sk_test_fixture');
  const event = {
    type: 'checkout.session.completed',
    account: 'acct_gym',
    livemode: false,
    data: { object: { id: 'cs_1' } },
  } as Stripe.Event;
  const merchant = {
    id: 'acct_gym',
    charges_enabled: true,
    payouts_enabled: true,
    metadata: { guild_business: 'gym' },
    controller: { fees: { payer: 'account' }, losses: { payments: 'stripe' } },
    capabilities: { card_payments: 'active' },
  };
  const session = {
    livemode: false,
    mode: 'payment',
    currency: 'usd',
    payment_status: 'paid',
    status: 'complete',
    id: 'cs_1',
    amount_total: 6000,
    metadata: { booking_id: 'b1', business_id: 'gym', app: 'guild-coaching' },
    payment_intent: {
      status: 'succeeded',
      amount_received: 6000,
      latest_charge: { disputed: false, amount_refunded: 0 },
    },
  };
  const price = {
    id: 'price_1',
    active: true,
    livemode: false,
    currency: 'usd',
    unit_amount: 2000,
    recurring: { interval: 'month', interval_count: 1, usage_type: 'licensed' },
  };
  const sub = {
    id: 'sub_1',
    customer: 'cus_gym',
    livemode: false,
    status: 'active',
    metadata: { guild_business: 'gym' },
    items: { data: [{ price }] },
  };
  const checkout = vi.fn(),
    subscribe = vi.fn(async () => sub),
    update = vi.fn();
  Object.assign(stripe, {
    accounts: { retrieve: async () => merchant, create: vi.fn() },
    checkout: { sessions: { create: checkout, retrieve: async () => session } },
    prices: { retrieve: async () => price },
    customers: {
      retrieve: async () => ({
        metadata: { guild_business: 'gym' },
        invoice_settings: { default_payment_method: 'pm_gym' },
      }),
    },
    subscriptions: { create: subscribe, retrieve: async () => sub, update },
  });
  let claimed = false;
  const journal = {
    claimStart: vi.fn(async () => {
      if (claimed) return false;
      claimed = true;
      return true;
    }),
    record: vi.fn(),
  };
  return { stripe, merchant, event, session, price, checkout, subscribe, update, journal };
}
describe('Independent coach software in Stripe test mode', () => {
  it('never uses a production client or the previous transfer account', async () => {
    expect(() => stripeSandbox('wrong')).toThrow();
    expect(() => startMerchant({} as Stripe, 'gym')).toThrow();
    const { stripe, merchant, checkout } = fixture();
    merchant.controller.losses.payments = 'application';
    await expect(sessionCheckout(stripe, business, booking, 'http://localhost:3000')).rejects.toThrow();
    expect(checkout).not.toHaveBeenCalled();
  });
  it('charges the parent $60 directly on the merchant account, no subscription at checkout', async () => {
    const { stripe, checkout, subscribe } = fixture();
    await sessionCheckout(stripe, business, booking, 'http://localhost:3000');
    const [params, opts] = checkout.mock.calls[0];
    expect(params.line_items[0].price_data.unit_amount).toBe(6000);
    expect(params.payment_intent_data).toEqual({ metadata: params.metadata });
    expect(opts.stripeAccount).toBe('acct_gym');
    expect(subscribe).not.toHaveBeenCalled();
  });
  it.each([
    ['solo', 2000],
    ['club', 4900],
  ] as const)('starts %s once on a verified first payment', async (plan, cents) => {
    const { stripe, subscribe, price, journal, event } = fixture();
    price.unit_amount = cents;
    await Promise.all(
      [1, 2].map(() => firstPaidBooking(stripe, event, { ...business, plan }, booking, journal)),
    );
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ customer: 'cus_gym', items: [{ price: 'price_1', quantity: 1 }] }),
      { idempotencyKey: 'guild-subscription-gym' },
    );
    expect(journal.record).toHaveBeenCalledWith('gym', 'sub_1', 'active');
  });
  it.each(['checkout.session.expired', 'checkout.session.async_payment_failed', 'payment_intent.payment_failed', 'payment_intent.canceled'] as const)(
    'never starts billing for %s', async type => {
      const { stripe, subscribe, journal, event } = fixture();
      await firstPaidBooking(stripe, { ...event, type } as Stripe.Event, business, booking, journal);
      expect(journal.claimStart).not.toHaveBeenCalled();
      expect(subscribe).not.toHaveBeenCalled();
    }
  );
  it.each(['canceled', 'requires_payment_method', 'processing'])('rejects a %s payment behind checkout', async status => {
    const { stripe, subscribe, journal, event, session } = fixture();
    session.payment_intent.status = status;
    await firstPaidBooking(stripe, event, business, booking, journal);
    expect(journal.claimStart).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it('rejects an incorrect rate before charging', async () => {
    const { stripe, subscribe, journal, event } = fixture();
    await expect(
      firstPaidBooking(stripe, event, { ...business, plan: 'club' }, booking, journal),
    ).rejects.toThrow();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it.each(['wrong merchant', 'wrong booking', 'unpaid', 'refunded', 'disputed', 'free'])(
    'ignores %s events',
    async (reason) => {
      const { stripe, event, session, journal, subscribe } = fixture();
      if (reason === 'wrong merchant') event.account = 'acct_wrong';
      if (reason === 'wrong booking') session.metadata.booking_id = 'b2';
      if (reason === 'unpaid') session.payment_status = 'unpaid';
      if (reason === 'refunded') session.payment_intent.latest_charge.amount_refunded = 1;
      if (reason === 'disputed') session.payment_intent.latest_charge.disputed = true;
      await firstPaidBooking(
        stripe,
        event,
        business,
        { ...booking, cents: reason === 'free' ? 0 : 6000 },
        journal,
      );
      expect(subscribe).not.toHaveBeenCalled();
    },
  );
  it('voids future invoices on pause and resumes the same subscription', async () => {
    const { stripe, update } = fixture();
    for (const paused of [true, false])
      await setCollectionPaused(stripe, { ...business, subscription: 'sub_1' }, paused, String(paused));
    expect(update.mock.calls.map((c) => c[1])).toEqual([
      { pause_collection: { behavior: 'void' } },
      { pause_collection: '' },
    ]);
  });
});
