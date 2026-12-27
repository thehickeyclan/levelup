import Stripe from 'stripe';

// Deliberately separate from the shared production Stripe configuration.
// Never fall back to an Express transfer or a platform charge.
const sandboxes = new WeakSet<Stripe>();
export function requireTestMode(stripe: Stripe) {
  if (!sandboxes.has(stripe)) throw Error('Use a Guild test client');
}
export function stripeSandbox(key: string) {
  if (!key.startsWith('sk_test_')) throw Error('A Stripe test key is required');
  const stripe = new Stripe(key, { apiVersion: '2023-10-16' });
  sandboxes.add(stripe);
  return stripe;
}
