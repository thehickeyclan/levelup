import type Stripe from 'stripe';
import type { Business } from './coach-software';
import { requireTestMode } from './sandbox';

export const plans = { solo: 2000, club: 4900 } as const;

// This quote stays server-side. Only the amount, cadence and plan need to be shown.
// A verified Connect payment can prepare a review but never authorizes software billing.
export function softwareAgreement(b: Business) {
  const a = b.agreement;
  if (
    !a?.id ||
    !a.payer ||
    a.version !== 'GM-S1' ||
    a.revoked ||
    !Number.isSafeInteger(a.acceptedAt) ||
    a.acceptedAt <= 0 ||
    a.acceptedAt > Math.floor(Date.now() / 1000) ||
    !b.id ||
    !b.customer ||
    !b.account ||
    !b.priceId ||
    a.plan !== b.plan ||
    a.priceId !== b.priceId ||
    a.customer !== b.customer ||
    a.account !== b.account ||
    !Object.hasOwn(plans, b.plan)
  )
    throw Error('Current software authorization required');
  return a;
}

export function invoiceQuote(b: Business, booking: string, checkout: string) {
  const a = softwareAgreement(b);
  if (b.subscription || !booking || !checkout) throw Error('Invalid invoice review');
  return {
    acceptedAt: a.acceptedAt,
    business: b.id,
    payer: a.payer,
    agreement: a.id,
    version: a.version,
    customer: b.customer,
    merchant: b.account,
    price: b.priceId,
    plan: b.plan,
    booking,
    checkout,
    amount: plans[b.plan],
    currency: 'usd',
    interval: 'month',
  } as const;
}
export type InvoiceQuote = ReturnType<typeof invoiceQuote>;

// A trusted server adapter must resolve the authenticated payer and reload a
// short-lived stored quote on POST. Never take actor, quote or timestamp from JSON.
export type Confirmation = {
  actor: string;
  quote: InvoiceQuote;
  reviewedAt: number;
  confirmedAt: number;
  action: 'confirm-monthly';
};

export function requireConfirmation(b: Business, booking: string, checkout: string, consent: Confirmation) {
  const current = invoiceQuote(b, booking, checkout);
  const now = Math.floor(Date.now() / 1000);
  if (
    !consent?.quote ||
    consent.actor !== current.payer ||
    consent.action !== 'confirm-monthly' ||
    !Number.isSafeInteger(consent.reviewedAt) ||
    !Number.isSafeInteger(consent.confirmedAt) ||
    consent.reviewedAt < b.agreement!.acceptedAt ||
    consent.confirmedAt < consent.reviewedAt ||
    consent.confirmedAt > now ||
    now - consent.reviewedAt > 900 ||
    (Object.keys(current) as (keyof InvoiceQuote)[]).some((k) => consent.quote[k] !== current[k])
  )
    throw Error('Review and confirm the current invoice');
  return current;
}

// No invoices.pay or automatic retry. The owner confirms the first payment
// with Stripe. Every return, decline and duplicate rechecks the same invoice.
export async function initialInvoice(
  stripe: Stripe,
  b: Business,
  subscriptionId: string,
  consent: Confirmation,
) {
  requireTestMode(stripe);
  const q = requireConfirmation(b, consent.quote.booking, consent.quote.checkout, consent);
  const sub = await stripe.subscriptions.retrieve(subscriptionId, { expand: ['latest_invoice'] });
  const invoice = sub.latest_invoice;
  const item = sub.items.data[0];
  if (
    sub.livemode !== false ||
    sub.id !== subscriptionId ||
    sub.customer !== q.customer ||
    sub.metadata.guild_business !== q.business ||
    sub.metadata.agreement !== q.agreement ||
    sub.metadata.first_booking !== q.booking ||
    sub.metadata.plan !== q.plan ||
    sub.items.has_more ||
    sub.items.data.length !== 1 ||
    item.quantity !== 1 ||
    item.price.id !== q.price ||
    sub.cancel_at_period_end ||
    sub.cancel_at ||
    sub.pause_collection ||
    !invoice ||
    typeof invoice === 'string' ||
    !invoice.id ||
    invoice.livemode !== false ||
    invoice.billing_reason !== 'subscription_create' ||
    invoice.customer !== q.customer ||
    invoice.subscription !== sub.id ||
    invoice.currency !== q.currency ||
    invoice.lines.has_more ||
    invoice.lines.data.length !== 1 ||
    invoice.lines.data[0].price?.id !== q.price ||
    invoice.lines.data[0].quantity !== 1 ||
    invoice.total !== q.amount ||
    invoice.amount_due !== q.amount
  )
    throw Error('Initial invoice mismatch');
  if (
    sub.status === 'active' &&
    invoice.status === 'paid' &&
    invoice.paid &&
    invoice.amount_paid === q.amount &&
    invoice.amount_remaining === 0 &&
    !invoice.paid_out_of_band
  )
    return { state: 'paid', invoice: invoice.id } as const;
  if (
    sub.status === 'incomplete' &&
    invoice.status === 'open' &&
    !invoice.paid &&
    invoice.amount_paid === 0 &&
    invoice.amount_remaining === q.amount &&
    invoice.hosted_invoice_url &&
    new URL(invoice.hosted_invoice_url).origin === 'https://invoice.stripe.com'
  )
    return { state: 'confirm-payment', invoice: invoice.id, url: invoice.hosted_invoice_url } as const;
  return { state: 'review-required' } as const;
}
