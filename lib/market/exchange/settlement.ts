import { requireTestMode } from '../../stripe/sandbox';
import type Stripe from 'stripe';
import type { testPostage } from './postage';
import { calcMarketFees } from '../fees';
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
  const { pi, charge } = await prepaidPayment(stripe, sale);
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

type Provider = ReturnType<typeof testPostage>;
type Quote = Awaited<ReturnType<Provider['quote']>>;

// Choose before payment so that label purchase and settlement cannot disagree.
// Only server-created test quotes are eligible. Keep the selected quote with the order.
export function testShippingOptions(order: string, price: number, shipping: number, quote?: Quote) {
  if (
    !order ||
    !Number.isSafeInteger(price) ||
    price < 100 ||
    !Number.isSafeInteger(shipping) ||
    shipping < 0 ||
    !Number.isSafeInteger(price + shipping)
  )
    throw Error('Invalid order');
  const net = calcMarketFees(price).payoutCents;
  const self = {
    title: 'Ship on your own',
    payout: net + shipping,
    metadata: { fulfillment: 'self' },
  } as const;
  if (
    !quote ||
    quote.order !== order ||
    !quote.shipment ||
    !quote.rate ||
    !shipping ||
    quote.cents !== shipping
  )
    return [self] as const;
  return [
    {
      title: 'Ship with Guild',
      payout: net,
      metadata: { fulfillment: 'prepaid', shipment_id: quote.shipment, rate_id: quote.rate },
    },
    self,
  ] as const;
}

async function prepaidPayment(stripe: Stripe, sale: ExchangeSale) {
  requireTestMode(stripe);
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
  return { pi, charge };
}

export async function buyTestLabel(
  stripe: Stripe,
  sale: ExchangeSale,
  provider: Provider,
  quote: Quote,
  now: number,
) {
  const option = testShippingOptions(sale.id, sale.price, sale.shipping, quote)[0];
  if (
    option.metadata.fulfillment !== 'prepaid' ||
    sale.shipment !== quote.shipment ||
    sale.status !== 'paid' ||
    sale.disputed !== false ||
    sale.settlementId ||
    !(sale.paidAt <= now && now < sale.shipBy)
  )
    throw Error('Order not eligible for a label');
  const { pi } = await prepaidPayment(stripe, sale);
  if (pi.metadata.rate_id !== quote.rate) throw Error('Shipping rate mismatch');
  return provider.label(quote);
}
