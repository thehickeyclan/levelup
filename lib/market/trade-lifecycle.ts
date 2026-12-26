import { cancelPending, orderFields, release, type HeldOrder } from './reservation';
import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import { createNotification } from '@/lib/notifications';

export const ACTIVE_TRADE_STATUSES = ['receiver_accepted', 'fees_pending'] as const;

export type TradeLifecycleRow = {
  tenant_slug?: string;
  id: string;
  initiator_id: string;
  receiver_id: string;
  initiator_listing_id: string;
  receiver_listing_id: string;
  initiator_fee_paid: boolean;
  receiver_fee_paid: boolean;
  initiator_stripe_session_id: string | null;
  receiver_stripe_session_id: string | null;
};

export type TradeFeePaidSide = {
  userId: string;
  sessionId: string | null;
  side: 'initiator' | 'receiver';
};

/** Side that paid the trade fee when exactly one party has paid. */
export function tradeFeePaidSide(trade: TradeLifecycleRow): TradeFeePaidSide | null {
  if (trade.initiator_fee_paid && !trade.receiver_fee_paid) {
    return {
      userId: trade.initiator_id,
      sessionId: trade.initiator_stripe_session_id,
      side: 'initiator',
    };
  }
  if (trade.receiver_fee_paid && !trade.initiator_fee_paid) {
    return {
      userId: trade.receiver_id,
      sessionId: trade.receiver_stripe_session_id,
      side: 'receiver',
    };
  }
  return null;
}

export async function completeTradeListings(
  admin: SupabaseClient,
  listingIds: string[],
  buyer: string,
  tenant: string
) {
  const { data, error } = await admin
    .from('market_listings')
    .update({ status: 'traded', locked_buyer_id: null, locked_at: null })
    .eq('tenant_slug', tenant)
    .eq('locked_buyer_id', buyer)
    .eq('status', 'active')
    .in('id', listingIds)
    .select('id');
  if (error) throw Error('Trade needs review');
  if (data?.length !== listingIds.length) {
    const check = await admin
      .from('market_listings')
      .select('id')
      .eq('tenant_slug', tenant)
      .eq('status', 'traded')
      .in('id', listingIds);
    if (check.data?.length !== listingIds.length) throw Error('Trade needs review');
  }
  return data?.length === listingIds.length;
}

export async function refundTradeFeePayment(
  stripe: Stripe,
  sessionId: string | null | undefined
): Promise<boolean> {
  if (!sessionId) return false;
  try {
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    const paymentIntent =
      typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
    if (!paymentIntent) return false;
    await stripe.refunds.create(
      {
        payment_intent: paymentIntent,
        reason: 'requested_by_customer',
      },
      { idempotencyKey: 'guild-return-' + sessionId }
    );
    return true;
  } catch (err) {
    console.error('Trade fee refund failed:', sessionId, err);
    return false;
  }
}

export async function terminateActiveTrade(
  admin: SupabaseClient,
  stripe: Stripe | null,
  trade: TradeLifecycleRow,
  options: {
    finalStatus: 'expired' | 'cancelled';
    cancelledByUserId?: string;
  }
): Promise<{ refunded: boolean }> {
  const tenant = trade.tenant_slug;
  if (!tenant) throw Error('Missing tenant');
  const paidSide = tradeFeePaidSide(trade);
  const { data: link, error: linkError } = await admin
    .from('market_offers')
    .select('accepted_order_id')
    .eq('tenant_slug', tenant)
    .eq('accepted_trade_id', trade.id)
    .maybeSingle();
  if (linkError) throw Error('Unable to check trade payment');
  for (const side of ['initiator', 'receiver'] as const) {
    const sessionId =
      trade[(side + '_stripe_session_id') as 'initiator_stripe_session_id' | 'receiver_stripe_session_id'];
    if (!sessionId) continue;
    if (!stripe) throw Error('Unable to verify fees');
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.status === 'open') await stripe.checkout.sessions.expire(sessionId);
    if (
      session.status === 'complete' &&
      !(side === 'initiator' ? trade.initiator_fee_paid : trade.receiver_fee_paid)
    )
      throw Error('Payment confirmation pending');
  }
  if (link?.accepted_order_id) {
    const result = await admin
      .from('market_orders')
      .select(orderFields)
      .eq('tenant_slug', tenant)
      .eq('id', link.accepted_order_id)
      .maybeSingle();
    const order = result.data as HeldOrder | null;
    if (!order || (order.status !== 'cancelled' && !(await cancelPending(admin, order, stripe ?? undefined))))
      throw Error('Payment already in progress');
  }
  let refunded = false;
  for (const side of ['initiator', 'receiver'] as const) {
    if (!(side === 'initiator' ? trade.initiator_fee_paid : trade.receiver_fee_paid)) continue;
    if (
      !stripe ||
      !(await refundTradeFeePayment(
        stripe,
        side === 'initiator' ? trade.initiator_stripe_session_id : trade.receiver_stripe_session_id
      ))
    )
      throw Error('Refund requires review');
    refunded = true;
  }
  let query = admin
    .from('market_trades')
    .update({ status: options.finalStatus })
    .eq('tenant_slug', tenant)
    .eq('id', trade.id)
    .in('status', [...ACTIVE_TRADE_STATUSES])
    .eq('initiator_fee_paid', trade.initiator_fee_paid)
    .eq('receiver_fee_paid', trade.receiver_fee_paid);
  for (const field of ['initiator_stripe_session_id', 'receiver_stripe_session_id'] as const)
    query = trade[field] ? query.eq(field, trade[field]) : query.is(field, null);
  const final = await query.select('id').maybeSingle();
  if (!final.data) throw Error('Trade changed');
  await release(admin, tenant, trade.initiator_listing_id, trade.initiator_id);
  if (!link?.accepted_order_id) await release(admin, tenant, trade.receiver_listing_id, trade.initiator_id);
  await admin
    .from('market_offers')
    .update({ status: 'expired' })
    .eq('tenant_slug', tenant)
    .eq('accepted_trade_id', trade.id)
    .eq('status', 'accepted');
  const expired = options.finalStatus === 'expired';
  for (const side of ['initiator', 'receiver'] as const) {
    const paid = side === 'initiator' ? trade.initiator_fee_paid : trade.receiver_fee_paid;
    await createNotification(admin, {
      user_id: side === 'initiator' ? trade.initiator_id : trade.receiver_id,
      type: expired ? 'market_trade_expired' : 'market_trade_cancelled',
      title: expired ? 'Trade expired' : 'Trade canceled',
      body:
        (expired ? 'The trade window closed.' : 'This trade was canceled.') +
        (paid && refunded ? ' A refund for your trade fee was requested.' : '') +
        ' Do not ship.',
      data: { trade_id: trade.id, link: '/market/trade/' + trade.id },
    });
  }
  return { refunded };
}

export async function privateTradeThread(
  db: SupabaseClient,
  tenant: string,
  trade: { id: string; initiator_id: string; receiver_id: string }
) {
  const { data } = await db
    .from('guild_threads')
    .select('id,participant_ids')
    .eq('tenant_slug', tenant)
    .eq('trade_id', trade.id)
    .eq('thread_type', 'trade')
    .eq('is_public', false)
    .maybeSingle();
  const ids = data?.participant_ids;
  return Array.isArray(ids) &&
    ids.length === 2 &&
    ids.includes(trade.initiator_id) &&
    ids.includes(trade.receiver_id)
    ? data!.id
    : null;
}
