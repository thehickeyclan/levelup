import type { StartRecord } from './subscription-start';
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
  agreement: {
    id: 'terms1',
    plan: 'solo',
    priceId: 'price_1',
    customer: 'cus_gym',
    account: 'acct_gym',
    acceptedAt: 100,
  },
};
const booking = { id: 'b1', cents: 6000, business: 'gym', checkout: 'cs_1' };
function fixture() {
  const stripe = stripeSandbox('sk_test_fixture');
  const event = {
    type: 'checkout.session.completed',
    created: 110,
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
    created: 105,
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
    metadata: { guild_business: 'gym', plan: 'solo', first_booking: 'b1', agreement: 'terms1' },
    items: { data: [{ price, quantity: 1 }] },
  };
  const checkout = vi.fn(),
    subscribe = vi.fn(async () => sub),
    update = vi.fn();
  const history: (typeof sub)[] = [];
  Object.assign(stripe, {
    accounts: { retrieve: async () => merchant, create: vi.fn() },
    checkout: { sessions: { create: checkout, retrieve: async () => session } },
    prices: { retrieve: async () => price },
    customers: {
      retrieve: async () => ({
        id: 'cus_gym',
        livemode: false,
        metadata: { guild_business: 'gym' },
        invoice_settings: { default_payment_method: 'pm_gym' },
      }),
    },
    subscriptions: {
      list: async () => ({ data: history, has_more: false }),
      create: subscribe,
      retrieve: async () => sub,
      update,
    },
  });
  const records = new Map<string, StartRecord>();
  const journal = {
    read: vi.fn(async (id: string) => records.get(id) ?? null),
    compareAndSet: vi.fn(async (id: string, version: number | null, next: StartRecord) => {
      if ((records.get(id)?.version ?? null) !== version) return false;
      records.set(id, next);
      return true;
    }),
  };
  return {
    stripe,
    merchant,
    event,
    session,
    price,
    checkout,
    subscribe,
    update,
    journal,
    records,
    sub,
    history,
  };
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
    const { stripe, subscribe, price, journal, event, sub, records } = fixture();
    sub.metadata.plan = plan;
    price.unit_amount = cents;
    await Promise.all(
      [1, 2].map(() =>
        firstPaidBooking(
          stripe,
          event,
          { ...business, plan, agreement: { ...business.agreement!, plan } },
          booking,
          journal,
        ),
      ),
    );
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ customer: 'cus_gym', items: [{ price: 'price_1', quantity: 1 }] }),
      { idempotencyKey: 'guild-subscription-gym' },
    );
    expect(records.get('gym')).toMatchObject({ subscription: 'sub_1', providerStatus: 'active' });
  });
  it.each([
    'checkout.session.expired',
    'checkout.session.async_payment_failed',
    'payment_intent.payment_failed',
    'payment_intent.canceled',
  ] as const)('never starts billing for %s', async (type) => {
    const { stripe, subscribe, journal, event } = fixture();
    await firstPaidBooking(stripe, { ...event, type } as Stripe.Event, business, booking, journal);
    expect(journal.compareAndSet).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it.each(['canceled', 'requires_payment_method', 'processing'])(
    'rejects a %s payment behind checkout',
    async (status) => {
      const { stripe, subscribe, journal, event, session } = fixture();
      session.payment_intent.status = status;
      await firstPaidBooking(stripe, event, business, booking, journal);
      expect(journal.compareAndSet).not.toHaveBeenCalled();
      expect(subscribe).not.toHaveBeenCalled();
    },
  );
  it('rejects an incorrect rate before charging', async () => {
    const { stripe, subscribe, journal, event } = fixture();
    await expect(
      firstPaidBooking(
        stripe,
        event,
        { ...business, plan: 'club', agreement: { ...business.agreement!, plan: 'club' } },
        booking,
        journal,
      ),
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
describe('sandbox start reconciliation', () => {
  it('recovers a lost response from provider history without a second create', async () => {
    const { stripe, event, journal, subscribe, sub, history, records } = fixture();
    subscribe.mockImplementationOnce(async () => {
      history.push(sub);
      throw Error('timeout');
    });
    const run = () => firstPaidBooking(stripe, event, business, booking, journal);
    await expect(run()).rejects.toThrow('timeout');
    await Promise.all([run(), run()]);
    await run();
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(records.get('gym')?.subscription).toBe(sub.id);
  });
  it('retries a timeout before creation using identical parameters and key', async () => {
    const { stripe, event, journal, subscribe, records } = fixture();
    subscribe.mockRejectedValueOnce(Error('timeout'));
    const run = () => firstPaidBooking(stripe, event, business, booking, journal);
    await expect(run()).rejects.toThrow('timeout');
    await run();
    expect(subscribe).toHaveBeenCalledTimes(2);
    expect(subscribe.mock.calls[1]).toEqual(subscribe.mock.calls[0]);
    expect(records.get('gym')?.subscription).toBe('sub_1');
  });
  it('never recreates an ambiguous old start, but can reconcile it later', async () => {
    const { stripe, event, journal, subscribe, records, history, sub } = fixture();
    subscribe.mockRejectedValueOnce(Error('timeout'));
    const run = () => firstPaidBooking(stripe, event, business, booking, journal);
    await expect(run()).rejects.toThrow('timeout');
    records.get('gym')!.started -= 3600001;
    await expect(run()).rejects.toThrow('Reconcile');
    history.push(sub);
    await run();
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(records.get('gym')?.subscription).toBe('sub_1');
  });
  it('recovers after journal write failure with the original provider result', async () => {
    const { stripe, event, journal, subscribe, records, history, sub } = fixture();
    const save = journal.compareAndSet.getMockImplementation()!;
    journal.compareAndSet.mockImplementationOnce(save).mockRejectedValueOnce(Error('write failed'));
    const run = () => firstPaidBooking(stripe, event, business, booking, journal);
    await expect(run()).rejects.toThrow('write failed');
    history.push(sub);
    await run();
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(records.get('gym')?.subscription).toBe('sub_1');
  });
  it.each(['incomplete', 'past_due', 'canceled', 'incomplete_expired'])(
    'records %s without restarting',
    async (status) => {
      const { stripe, event, journal, subscribe, sub, records } = fixture();
      sub.status = status;
      await firstPaidBooking(stripe, event, business, booking, journal);
      await firstPaidBooking(stripe, event, business, booking, journal);
      expect(subscribe).toHaveBeenCalledTimes(1);
      expect(records.get('gym')?.providerStatus).toBe(status);
    },
  );
  it('does not enroll a legacy customer or bill a canceled booking', async () => {
    const { stripe, event, journal, subscribe, session } = fixture();
    await firstPaidBooking(stripe, event, { ...business, agreement: undefined }, booking, journal);
    await firstPaidBooking(stripe, event, { ...business, subscription: 'current' }, booking, journal);
    await firstPaidBooking(stripe, event, business, { ...booking, cancelled: true }, journal);
    session.created = 99;
    await firstPaidBooking(stripe, event, business, booking, journal);
    expect(journal.read).not.toHaveBeenCalled();
    expect(subscribe).not.toHaveBeenCalled();
  });
  it('does not replace another agreement or adopt a different customer subscription', async () => {
    const { stripe, event, journal, subscribe, history, sub } = fixture();
    sub.metadata.agreement = 'previous-contract';
    history.push(sub);
    await expect(firstPaidBooking(stripe, event, business, booking, journal)).rejects.toThrow('existing');
    expect(subscribe).not.toHaveBeenCalled();
  });
});

describe('Staged software agreement boundaries (no provider calls)', () => {
  it.each(['session predates consent', 'event predates consent', 'live envelope', 'previous split', 'transfer', 'Market', 'unmatched amount'])(
    'does not claim the business for %s',
    async (reason) => {
      const { stripe, event, session, journal, subscribe } = fixture();
      if (reason === 'session predates consent') session.created = business.agreement!.acceptedAt - 1;
      if (reason === 'event predates consent') event.created = business.agreement!.acceptedAt - 1;
      if (reason === 'live envelope') event.livemode = true;
      if (reason === 'previous split') Object.assign(session.payment_intent, { application_fee_amount: 900 });
      if (reason === 'transfer') Object.assign(session.payment_intent, { transfer_data: { destination: 'acct_other' } });
      if (reason === 'Market') session.metadata.app = 'guild-market';
      if (reason === 'unmatched amount') session.payment_intent.amount_received--;
      await firstPaidBooking(stripe, event, business, booking, journal);
      expect(journal.compareAndSet).not.toHaveBeenCalled();
      expect(subscribe).not.toHaveBeenCalled();
    },
  );

  it.each(['plan', 'account', 'priceId', 'customer'] as const)(
    'requires new authorization if the accepted %s changes',
    async (field) => {
      const { stripe, event, journal, subscribe } = fixture();
      const agreement = { ...business.agreement!, [field]: field === 'plan' ? 'club' : 'previous' };
      await firstPaidBooking(stripe, event, { ...business, agreement }, booking, journal);
      expect(journal.compareAndSet).not.toHaveBeenCalled();
      expect(subscribe).not.toHaveBeenCalled();
    },
  );

  it.each(['incomplete', 'incomplete_expired', 'past_due', 'canceled', 'unpaid'])(
    'records %s without starting another subscription on replay',
    async (state) => {
      const { stripe, event, journal, subscribe, sub, records } = fixture();
      sub.status = state;
      const deliver = () => firstPaidBooking(stripe, event, business, booking, journal);
      await deliver();
      await deliver();
      expect(subscribe).toHaveBeenCalledTimes(1);
      expect(records.get(business.id)).toMatchObject({ subscription: sub.id, providerStatus: state });
    },
  );

  it('keeps one club subscription across simultaneous deliveries and a second coach booking', async () => {
    const { stripe, event, journal, subscribe, price, sub, session } = fixture();
    const club: Business = { ...business, plan: 'club', agreement: { ...business.agreement!, plan: 'club' } };
    sub.metadata.plan = 'club';
    price.unit_amount = 4900;
    await Promise.all(Array.from({ length: 25 }, () => firstPaidBooking(stripe, event, club, booking, journal)));
    session.id = 'cs_second';
    session.metadata.booking_id = 'b2';
    const second = { ...event, data: { object: { id: session.id } } } as Stripe.Event;
    await firstPaidBooking(stripe, second, club, { ...booking, id: 'b2', checkout: session.id }, journal);
    expect(subscribe).toHaveBeenCalledTimes(1);
    expect(subscribe).toHaveBeenCalledWith(
      expect.objectContaining({ items: [{ price: price.id, quantity: 1 }] }),
      { idempotencyKey: 'guild-subscription-gym' },
    );
  });
});
