import { reconcileStart, type StartJournal } from './subscription-start';
import type Stripe from 'stripe';
import { requireTestMode } from './sandbox';

export const plans = { solo: 2000, club: 4900 } as const;
export type Business = {
  id: string;
  plan: keyof typeof plans;
  account: string; // Merchant for session payments
  customer: string; // Software customer on Guild's account
  priceId: string;
  subscription?: string;
  // Server-owned, explicit opt-in only. Existing businesses lack this grant.
  agreement?: {
    id: string;
    plan: keyof typeof plans;
    priceId: string;
    acceptedAt: number;
    customer: string;
    account: string;
  };
};
type Booking = { id: string; business: string; cents: number; checkout?: string; cancelled?: boolean };

export function startMerchant(stripe: Stripe, businessId: string) {
  requireTestMode(stripe);
  return stripe.accounts.create(
    {
      type: 'standard',
      country: 'US',
      metadata: { guild_business: businessId },
    },
    { idempotencyKey: 'guild-merchant-' + businessId },
  );
}
export async function sessionCheckout(stripe: Stripe, business: Business, booking: Booking, origin: string) {
  requireTestMode(stripe);
  if (
    !booking.id ||
    !business.id ||
    booking.business !== business.id ||
    !Number.isSafeInteger(booking.cents) ||
    booking.cents < 50 ||
    !['https://www.wrestlingguild.com', 'http://localhost:3000'].includes(origin)
  )
    throw Error('Invalid booking');
  const account = await stripe.accounts.retrieve(business.account);
  if (
    account.id !== business.account ||
    account.metadata?.guild_business !== business.id ||
    !account.charges_enabled ||
    !account.payouts_enabled ||
    account.capabilities?.card_payments !== 'active' ||
    account.controller?.fees?.payer !== 'account' ||
    account.controller?.losses?.payments !== 'stripe'
  )
    throw Error('Complete Stripe setup and verify payment responsibilities');
  const metadata = { app: 'guild-coaching', booking_id: booking.id, business_id: business.id };
  const back = origin + '/bookings';
  return stripe.checkout.sessions.create(
    {
      mode: 'payment',
      payment_method_types: ['card'],
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'usd',
            unit_amount: booking.cents,
            product_data: { name: 'Coaching session' },
          },
        },
      ],
      success_url: back,
      cancel_url: back,
      metadata,
      payment_intent_data: { metadata },
    },
    { stripeAccount: account.id, idempotencyKey: 'guild-direct-' + booking.id },
  );
}

// The caller resolves a server-owned booking and business from a verified
// Connect event. Never use a success-page visit to start billing.
export async function firstPaidBooking(
  stripe: Stripe,
  event: Stripe.Event,
  business: Business,
  booking: Booking,
  journal: StartJournal,
) {
  requireTestMode(stripe);
  if (
    !business.agreement?.id ||
    business.agreement.plan !== business.plan ||
    business.agreement.priceId !== business.priceId ||
    business.agreement.customer !== business.customer ||
    business.agreement.account !== business.account ||
    !Number.isSafeInteger(business.agreement.acceptedAt) ||
    business.agreement.acceptedAt <= 0 ||
    !Number.isSafeInteger(event.created) ||
    event.created < business.agreement.acceptedAt ||
    !booking.id ||
    booking.cancelled ||
    business.subscription ||
    !business.account ||
    !business.customer ||
    !business.id ||
    !booking.checkout ||
    booking.business !== business.id ||
    event.livemode !== false ||
    event.account !== business.account ||
    event.type !== 'checkout.session.completed' ||
    event.data.object.id !== booking.checkout
  )
    return;
  const session = await stripe.checkout.sessions.retrieve(
    booking.checkout,
    { expand: ['payment_intent.latest_charge'] },
    { stripeAccount: business.account },
  );
  const pi = session.payment_intent;
  if (
    session.livemode !== false ||
    !Number.isSafeInteger(session.created) ||
    session.created < business.agreement.acceptedAt ||
    session.mode !== 'payment' ||
    session.payment_status !== 'paid' ||
    session.status !== 'complete' ||
    session.id !== booking.checkout ||
    session.currency !== 'usd' ||
    !Number.isSafeInteger(booking.cents) ||
    booking.cents < 50 ||
    session.amount_total !== booking.cents ||
    session.metadata?.app !== 'guild-coaching' ||
    session.metadata.business_id !== business.id ||
    session.metadata.booking_id !== booking.id ||
    !pi ||
    typeof pi === 'string' ||
    pi.status !== 'succeeded' ||
    pi.amount_received !== booking.cents ||
    pi.application_fee_amount ||
    pi.transfer_data ||
    !pi.latest_charge ||
    typeof pi.latest_charge === 'string' ||
    pi.latest_charge.amount_refunded !== 0 ||
    pi.latest_charge.disputed !== false
  )
    return;
  const [price, customer] = await Promise.all([
    stripe.prices.retrieve(business.priceId),
    stripe.customers.retrieve(business.customer),
  ]);
  if (
    price.id !== business.priceId ||
    !price.active ||
    price.livemode !== false ||
    price.currency !== 'usd' ||
    price.unit_amount !== plans[business.plan] ||
    price.recurring?.interval !== 'month' ||
    price.recurring.interval_count !== 1 ||
    price.recurring.usage_type !== 'licensed' ||
    customer.deleted ||
    customer.livemode !== false ||
    customer.id !== business.customer ||
    customer.metadata.guild_business !== business.id ||
    !customer.invoice_settings.default_payment_method
  )
    throw Error('Verify subscription setup');
  return reconcileStart(stripe, business, booking.id, booking.checkout, journal);
}

// Only future invoices are voided. Preserve the current paid period and
// resume on the existing monthly cycle without backcharging skipped months.
export async function setCollectionPaused(
  stripe: Stripe,
  business: Business,
  paused: boolean,
  operation: string,
) {
  requireTestMode(stripe);
  if (!business.subscription || !operation) throw Error('Missing subscription or operation');
  const sub = await stripe.subscriptions.retrieve(business.subscription);
  if (
    sub.livemode !== false ||
    sub.customer !== business.customer ||
    sub.metadata.guild_business !== business.id ||
    sub.status !== 'active' ||
    sub.items.data.length !== 1 ||
    sub.items.data[0].price.id !== business.priceId
  )
    throw Error('Subscription mismatch');
  return stripe.subscriptions.update(
    sub.id,
    { pause_collection: paused ? { behavior: 'void' } : '' },
    { idempotencyKey: 'guild-billing-' + sub.id + '-' + operation },
  );
}
