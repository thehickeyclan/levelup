import type Stripe from 'stripe';
import { requireTestMode } from './sandbox';
import { requireConfirmation, type Confirmation } from './initial-invoice';
import type { Business } from './coach-software';

export type StartRecord = {
  version: number;
  fingerprint: string;
  started: number;
  leaseUntil: number;
  subscription?: string;
  providerStatus?: string;
};

// The adapter must atomically insert on null, or replace exactly one version.
// Keep the original booking and start time through errors and worker restarts.
export type StartJournal = {
  read: (business: string) => Promise<StartRecord | null>;
  compareAndSet: (business: string, expected: number | null, next: StartRecord) => Promise<boolean>;
};

export async function reconcileStart(
  stripe: Stripe,
  business: Business,
  bookingId: string,
  checkoutId: string,
  journal: StartJournal,
  consent: Confirmation,
) {
  requireTestMode(stripe);
  requireConfirmation(business, bookingId, checkoutId, consent);
  const key = 'guild-subscription-' + business.id;
  const { id, customer, priceId, plan, account, agreement } = business;
  if (!agreement || business.subscription) return;
  const fingerprint = JSON.stringify([
    id,
    customer,
    account,
    priceId,
    plan,
    bookingId,
    checkoutId,
    agreement.id,
    agreement.payer,
    agreement.version,
  ]);
  const prior = await journal.read(id);
  const now = Date.now();
  if (prior && prior.fingerprint !== fingerprint) throw Error('Reconcile original billing attempt');
  if (prior?.subscription) return prior.subscription;
  if (prior && prior.leaseUntil > now) return;
  const claim: StartRecord = {
    version: (prior?.version ?? 0) + 1,
    fingerprint,
    started: prior?.started ?? now,
    leaseUntil: now + 90000,
  };
  if (!(await journal.compareAndSet(id, prior?.version ?? null, claim))) return;
  const done = { ...claim, version: claim.version + 1, leaseUntil: 0 };
  try {
    // Include canceled and incomplete history. Neither permits a replacement.
    const history = await stripe.subscriptions.list({ customer, status: 'all', limit: 2 });
    if (history.has_more || history.data.length > 1) throw Error('Review existing customer subscriptions');
    let sub = history.data[0];
    if (!sub) {
      // After the bounded retry window, only reconcile an existing result.
      const age = Date.now() - claim.started;
      if (!Number.isFinite(age) || age < 0 || age >= 3600000)
        throw Error('Reconcile original billing attempt');
      requireConfirmation(business, bookingId, checkoutId, consent);
      sub = await stripe.subscriptions.create(
        {
          customer,
          items: [{ price: priceId, quantity: 1 }],
          payment_behavior: 'default_incomplete',
          metadata: { guild_business: id, plan, first_booking: bookingId, agreement: agreement.id },
        },
        { idempotencyKey: key },
      );
    }
    if (
      !sub.id ||
      sub.livemode !== false ||
      sub.customer !== customer ||
      sub.metadata.guild_business !== id ||
      sub.metadata.plan !== plan ||
      sub.metadata.first_booking !== bookingId ||
      sub.metadata.agreement !== agreement.id ||
      sub.items.data.length !== 1 ||
      sub.items.has_more ||
      sub.items.data[0].price.id !== priceId ||
      sub.items.data[0].quantity !== 1
    )
      throw Error('Review existing customer subscriptions');
    // A provider record is not an entitlement. Incomplete or canceled results
    // are terminal for this initiation and must never start another charge.
    if (
      !(await journal.compareAndSet(id, claim.version, {
        ...done,
        subscription: sub.id,
        providerStatus: sub.status,
      }))
    )
      throw Error('Reconcile concurrent billing update');
    return sub.id;
  } catch (error) {
    // If the final write actually succeeded its newer version wins. If the
    // store is offline, another worker can recover after lease expiry.
    await journal.compareAndSet(id, claim.version, done).catch(() => false);
    throw error;
  }
}
