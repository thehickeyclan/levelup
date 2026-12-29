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
  connectKeys.set(stripe, key);
  return stripe;
}

// The installed SDK predates Accounts v2. Keep the transport private to test clients.
const connectKeys = new WeakMap<Stripe, string>();
export async function sandboxConnect(
  stripe: Stripe,
  resource: 'accounts' | 'account_links',
  body: object,
  operation: string,
) {
  requireTestMode(stripe);
  const key = connectKeys.get(stripe);
  if (!key || !/^[a-zA-Z0-9_-]{1,240}$/.test(operation)) throw Error('Invalid sandbox operation');
  const [balance, platform] = await Promise.all([stripe.balance.retrieve(), stripe.accounts.retrieve()]);
  if (balance.livemode !== false || platform.settings?.dashboard?.display_name !== 'The Guild sandbox')
    throw Error('Wrong Stripe sandbox');
  const response = await fetch('https://api.stripe.com/v2/core/' + resource, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
    headers: {
      Authorization: 'Bearer ' + key,
      'Content-Type': 'application/json',
      'Stripe-Version': '2026-12-16.endive',
      'Idempotency-Key': operation,
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Error('Stripe sandbox ' + resource + ' failed (' + response.status + ')');
  const value = await response.json();
  if (value?.livemode !== false) throw Error('Unexpected Stripe mode');
  return value;
}
