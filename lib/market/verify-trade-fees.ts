import { getStripeInstance } from '@/lib/stripe/webhooks';
import { paymentMatches } from './checkout-state';
import { calcMarketTradeFees } from './fees';

type FeeTrade = {
  id: string;
  initiator_id: string;
  receiver_id: string;
  initiator_stripe_session_id: string | null;
  receiver_stripe_session_id: string | null;
  boot_amount_cents: number | null;
};

// Paid flags survive refunds. Ask the provider before releasing the shipment
// step and before recording a payout. An outage cannot establish a dispute.
export async function verifyTradeFees(tenant: string, trade: FeeTrade) {
  try {
    const stripe = getStripeInstance(tenant);
    const results = await Promise.all(
      (['initiator', 'receiver'] as const).map(async (side) => {
        const id = trade[`${side}_stripe_session_id` as const];
        if (!id) return 'hold';
        const session = await stripe.checkout.sessions.retrieve(id, {
          expand: ['payment_intent.latest_charge'],
        });
        const expected = calcMarketTradeFees({
          bootAmountCents: trade.boot_amount_cents,
          paysBootFee: side === 'initiator',
        }).totalFeeCents;
        const m = session.metadata;
        if (
          !paymentMatches(session, id, expected) ||
          m?.app !== 'guild-market' ||
          m.market_trade_fee !== 'true' ||
          m.tenant_slug !== tenant ||
          m.trade_id !== trade.id ||
          m.payer_side !== side ||
          m.payer_id !== trade[`${side}_id` as const]
        )
          return 'hold';
        const intent = session.payment_intent;
        if (
          !intent ||
          typeof intent === 'string' ||
          !intent.latest_charge ||
          typeof intent.latest_charge === 'string'
        )
          return 'retry';
        return intent.status === 'succeeded' &&
          intent.amount_received === expected &&
          intent.currency === 'usd' &&
          intent.latest_charge.disputed === false &&
          intent.latest_charge.amount_refunded === 0
          ? 'clear'
          : 'hold';
      }),
    );
    return results.includes('hold') ? 'hold' : results.includes('retry') ? 'retry' : 'clear';
  } catch {
    return 'retry';
  }
}
