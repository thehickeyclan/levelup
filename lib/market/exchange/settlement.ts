import { requireTestMode } from '../../stripe/sandbox';
import type Stripe from 'stripe';
import { inspect, type ExchangeSale, type ParcelScan } from './inspection';

// Only test-mode sales enter this workflow. Production orders stay on the
// seller-postage flow until a private, durable order journal is provisioned.
export type SettlementStore = {
  // Atomically match the order version, recipient, status and dispute state,
  // and reserve ONE terminal action. Uncertain outcomes require reconciliation.
  claim: (sale: ExchangeSale, action: 'release' | 'refund') => Promise<boolean>;
  finish: (orderId: string, action: 'release' | 'refund', reference: string) => Promise<void>;
};
export async function settleTestSale(
  stripe: Stripe,
  store: SettlementStore,
  sale: ExchangeSale,
  scan: ParcelScan,
  now: number,
) {
  requireTestMode(stripe);
  const decision = inspect(sale, scan, now);
  if (decision.action !== 'release' && decision.action !== 'refund') return decision;
  const pi = await stripe.paymentIntents.retrieve(sale.paymentIntent, { expand: ['latest_charge'] });
  const charge = pi.latest_charge;
  if (
    pi.livemode !== false ||
    pi.id !== sale.paymentIntent ||
    pi.status !== 'succeeded' ||
    pi.currency !== 'usd' ||
    pi.amount_received !== sale.price + sale.shipping ||
    pi.metadata?.market_order_id !== sale.id ||
    pi.metadata?.tenant_slug !== 'guild' ||
    pi.metadata?.seller_id !== sale.sellerId ||
    pi.metadata?.buyer_id !== sale.buyerId ||
    pi.metadata?.fulfillment !== 'prepaid' ||
    pi.metadata?.shipment_id !== sale.shipment ||
    pi.transfer_data ||
    !charge ||
    typeof charge === 'string' ||
    charge.disputed !== false ||
    charge.amount_refunded !== 0 ||
    !charge.paid ||
    charge.transfer
  )
    throw Error('Payment requires review');
  if (decision.action === 'release') {
    const account = await stripe.accounts.retrieve(sale.account);
    if (
      account.id !== sale.account ||
      account.metadata?.market_recipient_id !== sale.recipientId ||
      account.capabilities?.transfers !== 'active' ||
      !account.payouts_enabled
    )
      throw Error('Seller payout setup incomplete');
  }
  if (!(await store.claim(sale, decision.action))) return { action: 'hold' } as const;
  const metadata = { market_order_id: sale.id, tenant_slug: 'guild' };
  const options = { idempotencyKey: 'guild-market-' + decision.action + '-' + sale.id };
  if (decision.action === 'refund') {
    const refund = await stripe.refunds.create(
      { payment_intent: pi.id, amount: pi.amount_received, metadata },
      options,
    );
    if (refund.status !== 'succeeded') throw Error('Reconcile pending refund');
    await store.finish(sale.id, 'refund', refund.id);
  } else {
    const transfer = await stripe.transfers.create(
      {
        amount: decision.cents,
        currency: 'usd',
        source_transaction: charge.id,
        destination: sale.account,
        metadata,
      },
      options,
    );
    await store.finish(sale.id, 'release', transfer.id);
  }
  return decision;
}
