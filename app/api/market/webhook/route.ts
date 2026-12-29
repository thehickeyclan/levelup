import { verifyTradeFees } from '@/lib/market/verify-trade-fees';
import { NextRequest, NextResponse } from 'next/server';
import Stripe from 'stripe';
import { headers } from 'next/headers';
import { getStripeInstance } from '@/lib/stripe/webhooks';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantByDomain } from '@/config/tenants';
import { createNotification } from '@/lib/notifications';
import { detectListingFollowEvents, notifyListingFollowers } from '@/lib/market/notify-listing-followers';
import { adoptLegacyHold, inventory, orderFields, type HeldOrder } from '@/lib/market/reservation';
import { paymentMatches, shippingDestination } from '@/lib/market/checkout-state';
import { calcMarketTradeFees } from '@/lib/market/fees';
import { findOrCreateThread } from '@/lib/guild-messaging';
import { normalizePhone, sendSms } from '@/lib/twilio';
function getMarketWebhookSecret(tenantSlug: string): string {
  const key =
    process.env.MARKET_STRIPE_WEBHOOK_SECRET?.trim() ||
    process.env[`${tenantSlug.toUpperCase().replace(/-/g, '_')}_MARKET_STRIPE_WEBHOOK_SECRET`] ||
    process.env.GUILD_MARKET_STRIPE_WEBHOOK_SECRET;
  if (!key) throw new Error('Market webhook secret not configured');
  return key;
}

async function holdTrade(db: ReturnType<typeof createAdminClient>, tenant: string, id: string) {
  const held = await db
    .from('market_trades')
    .update({ status: 'disputed' })
    .eq('tenant_slug', tenant)
    .eq('id', id)
    .eq('status', 'fees_pending');
  return held.error
    ? NextResponse.json({ error: 'Payment requires reconciliation.' }, { status: 503 })
    : NextResponse.json({ received: true });
}

export async function POST(req: NextRequest) {
  const body = await req.text();
  const signature = req.headers.get('stripe-signature');
  if (!signature) {
    return NextResponse.json({ error: 'Missing stripe-signature' }, { status: 400 });
  }

  const headersList = await headers();
  const host = headersList.get('host') || '';
  const tenant = getTenantByDomain(host) ?? { slug: 'guild' };

  let event: Stripe.Event;
  try {
    const stripe = getStripeInstance(tenant.slug);
    event = stripe.webhooks.constructEvent(body, signature, getMarketWebhookSecret(tenant.slug));
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Webhook verification failed';
    console.error('Market webhook signature error:', message);
    return NextResponse.json({ error: message }, { status: 400 });
  }

  const paymentDb = () => createAdminClient(tenant.slug);
  const received = () => NextResponse.json({ received: true });
  const retry = () => NextResponse.json({ error: 'Payment requires reconciliation.' }, { status: 503 });
  if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
    const obj = event.data.object as Stripe.Charge | Stripe.Dispute;
    const pi = typeof obj.payment_intent === 'string' ? obj.payment_intent : obj.payment_intent?.id;
    if (pi) {
      const admin = paymentDb();
      const refunded = event.type === 'charge.refunded' && (obj as Stripe.Charge).refunded;
      const { data: orders, error } = await admin
        .from('market_orders')
        .update({ status: refunded ? 'refunded' : 'disputed' })
        .eq('tenant_slug', tenant.slug)
        .eq('stripe_payment_intent_id', pi)
        .in('status', ['paid', 'shipped', 'completed', 'delivered', 'disputed'])
        .select('id');
      if (error) return retry();
      if (!orders?.length) {
        // Fee intents predate the trade metadata on payment intents. Match the
        // provider's Checkout session to the stored side before placing a hold.
        try {
          const sessions = await getStripeInstance(tenant.slug).checkout.sessions.list({
            payment_intent: pi,
            limit: 1,
          });
          const fee = sessions.data[0];
          const m = fee?.metadata;
          if (m?.app !== 'guild-market' || m.market_trade_fee !== 'true' || m.tenant_slug !== tenant.slug)
            return received();
          const side = m.payer_side;
          if (!m.trade_id || !m.payer_id || (side !== 'initiator' && side !== 'receiver')) return retry();
          const held = await admin
            .from('market_trades')
            .update({ status: 'disputed' })
            .eq('tenant_slug', tenant.slug)
            .eq('id', m.trade_id)
            .eq(side + '_id', m.payer_id)
            .eq(side + '_stripe_session_id', fee.id)
            // A routine cancellation can refund one side before unlocking both
            // pairs. Let that flow finish. Check both charges again at shipment.
            .eq('initiator_fee_paid', true)
            .eq('receiver_fee_paid', true)
            .in('status', ['shipping', 'completed']);
          if (held.error) return retry();
        } catch {
          return retry();
        }
      }
    }
    return received();
  }
  if (
    event.type === 'checkout.session.completed' ||
    event.type === 'checkout.session.async_payment_succeeded'
  ) {
    const session = event.data.object as Stripe.Checkout.Session;
    if (session.metadata?.app !== 'guild-market') {
      return NextResponse.json({ received: true });
    }

    const rawSlug = (session.metadata?.tenant_slug as string | undefined)?.trim().toLowerCase();
    if (rawSlug !== tenant.slug) return received();
    const tenantSlug = tenant.slug;
    if (session.payment_status !== 'paid') return received();
    const supabase = paymentDb();

    if (session.metadata?.market_trade_fee === 'true') {
      const tradeId = session.metadata.trade_id;
      const payerSide = session.metadata.payer_side;
      if (!tradeId || !payerSide) return NextResponse.json({ received: true });

      if (!['initiator', 'receiver'].includes(payerSide)) return received();
      const side = payerSide === 'initiator' ? 'initiator' : 'receiver';
      const { data: deal, error: lookup } = await supabase
        .from('market_trades')
        .select(
          'id,status,initiator_id,receiver_id,boot_amount_cents,initiator_stripe_session_id,receiver_stripe_session_id,initiator_fee_paid,receiver_fee_paid',
        )
        .eq('tenant_slug', tenantSlug)
        .eq('id', tradeId)
        .maybeSingle();
      if (lookup || !deal) return retry();

      const expected = calcMarketTradeFees({
        bootAmountCents: deal.boot_amount_cents,
        paysBootFee: side === 'initiator',
      }).totalFeeCents;
      if (
        !['receiver_accepted', 'fees_pending', 'shipping', 'disputed', 'completed'].includes(deal.status) ||
        session.metadata.payer_id !== deal[`${side}_id` as const] ||
        !paymentMatches(session, deal[`${side}_stripe_session_id` as const], expected)
      )
        return retry();
      if (['completed', 'disputed', 'shipping'].includes(deal.status)) return received();
      if (!deal[`${side}_fee_paid` as const]) {
        const { error } = await supabase
          .from('market_trades')
          .update({ [side + '_fee_paid']: true, status: 'fees_pending' })
          .eq('id', tradeId)
          .eq('tenant_slug', tenantSlug)
          .eq(side + '_stripe_session_id', session.id)
          .in('status', ['receiver_accepted', 'fees_pending']);
        if (error) return retry();
      }
      const { data: trade, error: readError } = await supabase
        .from('market_trades')
        .select(
          'initiator_fee_paid,receiver_fee_paid,initiator_listing_id,receiver_listing_id,initiator_id,receiver_id',
        )
        .eq('tenant_slug', tenantSlug)
        .eq('id', tradeId)
        .single();
      if (readError || !trade) return retry();
      if (trade.initiator_fee_paid && trade.receiver_fee_paid && Number(deal.boot_amount_cents) === 0) {
        const check = await verifyTradeFees(tenantSlug, deal);
        if (check === 'retry') return retry();
        if (check === 'hold') return holdTrade(supabase, tenantSlug, tradeId);
        const { data: won, error: finished } = await supabase
          .from('market_trades')
          .update({ status: 'shipping' })
          .eq('tenant_slug', tenantSlug)
          .eq('id', tradeId)
          .eq('status', 'fees_pending')
          .eq('initiator_fee_paid', true)
          .eq('receiver_fee_paid', true)
          .select('id')
          .maybeSingle();
        if (finished) return retry();
        // The database closes both reserved listings in this same transaction.
        if (!won) return received();
        await createNotification(supabase, {
          user_id: trade.initiator_id,
          type: 'market_trade_completed',
          title: 'Trade update',
          body: 'Check payment and shipping details before you ship. Keep addresses out of chat.',
          data: { trade_id: tradeId, link: '/market/trade/' + tradeId },
        });
        await createNotification(supabase, {
          user_id: trade.receiver_id,
          type: 'market_trade_completed',
          title: 'Trade update',
          body: 'Check payment and shipping details before you ship. Keep addresses out of chat.',
          data: { trade_id: tradeId, link: '/market/trade/' + tradeId },
        });
      }

      return NextResponse.json({ received: true });
    }

    if (session.metadata?.market_checkout !== 'true') {
      return NextResponse.json({ received: true });
    }

    const orderId = session.metadata.market_order_id;
    const listingId = session.metadata.listing_id;
    if (!orderId || !listingId) {
      console.error('Market webhook missing order/listing', session.metadata);
      return NextResponse.json({ error: 'Missing metadata' }, { status: 500 });
    }

    const result = await supabase
      .from('market_orders')
      .select(orderFields + ',stripe_payment_intent_id,shipping_address')
      .eq('tenant_slug', tenantSlug)
      .eq('listing_id', listingId)
      .eq('id', orderId)
      .maybeSingle();
    const existing = result.data as unknown as
      | (HeldOrder & {
          stripe_payment_intent_id: string | null;
          shipping_address: import('@/lib/market/shipping').ShippingAddress | null;
        })
      | null;
    if (result.error || !existing) return retry();
    const pi =
      typeof session.payment_intent === 'string' ? session.payment_intent : session.payment_intent?.id;
    if (
      !pi ||
      !paymentMatches(
        session,
        existing.stripe_checkout_session_id,
        existing.amount_cents + existing.shipping_cents,
      ) ||
      existing.buyer_id !== session.metadata.buyer_id ||
      existing.seller_id !== session.metadata.seller_id
    )
      return retry();
    if (existing.status !== 'pending_payment' && existing.status !== 'paid')
      return existing.stripe_payment_intent_id === pi ? received() : retry();
    const intent = await getStripeInstance(tenantSlug).paymentIntents.retrieve(pi, {
      expand: ['latest_charge'],
    });
    const charge = intent.latest_charge;
    if (
      intent.status !== 'succeeded' ||
      intent.currency !== 'usd' ||
      intent.amount_received !== session.amount_total ||
      !charge ||
      typeof charge === 'string'
    )
      return retry();
    if (charge.disputed || charge.amount_refunded > 0) {
      const hold = await supabase
        .from('market_orders')
        .update({ stripe_payment_intent_id: pi, status: charge.refunded ? 'refunded' : 'disputed' })
        .eq('id', orderId)
        .eq('tenant_slug', tenantSlug)
        .in('status', ['pending_payment', 'paid']);
      return hold.error ? retry() : received();
    }
    const dest =
      shippingDestination(session) ??
      (session.shipping_address_collection ? null : existing.shipping_address);
    if (!dest?.name || !dest?.line1 || !dest?.city || !dest?.state || !dest?.zip) return retry();
    const { data: pair, error: pairErr } = await supabase
      .from('market_listings')
      .select('status,locked_buyer_id,locked_at')
      .eq('tenant_slug', tenantSlug)
      .eq('id', listingId)
      .eq('seller_id', existing.seller_id)
      .maybeSingle();
    if (pairErr || !pair) return retry();
    if (existing.status === 'paid' && existing.stripe_payment_intent_id !== pi) return retry();
    if (
      existing.status === 'paid' &&
      (pair.status !== 'active' ||
        pair.locked_buyer_id !== existing.buyer_id ||
        Date.parse(pair.locked_at) !== Date.parse(existing.created_at))
    )
      return received();
    if (
      Date.parse(pair.locked_at) !== Date.parse(existing.created_at) ||
      pair.locked_buyer_id !== existing.buyer_id
    ) {
      if (!(await adoptLegacyHold(supabase, existing, session))) return retry();
      pair.locked_buyer_id = existing.buyer_id;
      pair.locked_at = existing.created_at;
    }
    if (pair.status !== 'active' || pair.locked_buyer_id !== existing.buyer_id) return retry();
    const link = await supabase
      .from('market_offers')
      .select('accepted_trade_id,offer_type,status')
      .eq('tenant_slug', tenantSlug)
      .eq('accepted_order_id', orderId)
      .maybeSingle();
    if (link.error || (link.data && link.data.status !== 'accepted')) return retry();
    const tradeId = link.data?.accepted_trade_id;
    if (Boolean(tradeId) !== (link.data?.offer_type === 'cash_and_trade')) return retry();
    // Stripe can collect the cash while a separate fee reversal is arriving.
    // Preserve the verified intent on the exact order even when the trade is held.
    async function holdCash() {
      const result = await supabase
        .from('market_orders')
        .update({ status: 'disputed', stripe_payment_intent_id: pi, shipping_address: dest })
        .eq('tenant_slug', tenantSlug)
        .eq('id', orderId)
        .eq('stripe_checkout_session_id', session.id)
        .in('status', ['pending_payment', 'paid'])
        .select('id')
        .maybeSingle();
      if (result.error) return retry();
      if (result.data) return received();
      const prior = await supabase
        .from('market_orders')
        .select('status,stripe_payment_intent_id')
        .eq('tenant_slug', tenantSlug)
        .eq('id', orderId)
        .eq('stripe_checkout_session_id', session.id)
        .maybeSingle();
      return !prior.error &&
        prior.data &&
        prior.data.stripe_payment_intent_id === pi &&
        ['disputed', 'refunded'].includes(prior.data.status)
        ? received()
        : retry();
    }
    if (tradeId) {
      const { data: deal } = await supabase
        .from('market_trades')
        .select(
          'id,initiator_listing_id,status,initiator_id,receiver_id,boot_amount_cents,initiator_stripe_session_id,receiver_stripe_session_id',
        )
        .eq('tenant_slug', tenantSlug)
        .eq('id', tradeId)
        .eq('initiator_id', existing.buyer_id)
        .eq('receiver_id', existing.seller_id)
        .eq('receiver_listing_id', listingId)
        .eq('boot_amount_cents', existing.amount_cents)
        .eq('initiator_fee_paid', true)
        .eq('receiver_fee_paid', true)
        .in('status', ['fees_pending', 'shipping', 'disputed', 'completed'])
        .maybeSingle();
      if (!deal) return retry();
      if (deal.status === 'disputed') return holdCash();
      if (['completed', 'shipping'].includes(deal.status))
        return existing.status === 'paid' ? received() : retry();
      if (!deal.initiator_listing_id) return retry();
      const check = await verifyTradeFees(tenantSlug, deal);
      if (check === 'retry') return retry();
      if (check === 'hold') return holdCash();
    }
    const remaining = (await inventory(supabase, listingId)).filter((row) => row.qty > 0);
    // Multiple legacy sizes may already have been reserved by different buyers.
    const otherHolds =
      existing.size_us != null && !remaining.length
        ? await supabase
            .from('market_orders')
            .select('id')
            .eq('listing_id', listingId)
            .eq('tenant_slug', tenantSlug)
            .eq('status', 'pending_payment')
            .neq('id', existing.id)
            .limit(1)
        : null;
    if (otherHolds?.error) return retry();
    const soldOut = !remaining.length && !otherHolds?.data?.length;
    if (existing.status === 'pending_payment') {
      const { data: paid, error: paymentError } = await supabase
        .from('market_orders')
        .update({ status: 'paid', stripe_payment_intent_id: pi, shipping_address: dest })
        .eq('id', orderId)
        .eq('tenant_slug', tenantSlug)
        .eq('stripe_checkout_session_id', session.id)
        .eq('status', 'pending_payment')
        .select('id')
        .maybeSingle();
      if (paymentError) return retry();
      if (!paid) return retry();
    }
    if (tradeId) {
      const finished = await supabase
        .from('market_trades')
        .update({ status: 'shipping' })
        .eq('tenant_slug', tenantSlug)
        .eq('id', tradeId)
        .eq('status', 'fees_pending')
        .select('id')
        .maybeSingle();
      if (finished.error) return retry();
      if (!finished.data) {
        const current = await supabase
          .from('market_trades')
          .select('status')
          .eq('tenant_slug', tenantSlug)
          .eq('id', tradeId)
          .maybeSingle();
        if (current.error || !current.data) return retry();
        if (current.data.status === 'disputed') return holdCash();
        return ['shipping', 'completed'].includes(current.data.status) ? received() : retry();
      }
    } else {
      const { data: closed, error: closeError } = await supabase
        .from('market_listings')
        .update({
          ...(remaining.length
            ? { size: Math.min(...remaining.map((r) => r.size)) }
            : soldOut
              ? { status: 'sold' }
              : {}),
          locked_buyer_id: null,
          locked_at: null,
        })
        .eq('id', listingId)
        .eq('tenant_slug', tenantSlug)
        .eq('status', 'active')
        .eq('locked_buyer_id', existing.buyer_id)
        .eq('locked_at', pair.locked_at)
        .select('id')
        .maybeSingle();
      if (closeError || !closed) return retry();
    }
    if (soldOut)
      await supabase
        .from('market_offers')
        .update({ status: 'declined' })
        .eq('listing_id', listingId)
        .eq('tenant_slug', tenantSlug)
        .eq('status', 'pending');
    const sellerId = existing.seller_id;
    const { data: listingRow } = await supabase
      .from('market_listings')
      .select('title, brand, model, seller_id')
      .eq('id', listingId)
      .maybeSingle();
    const listingTitle = (listingRow?.title as string) || 'listing';

    if (listingRow && soldOut && !tradeId) {
      void notifyListingFollowers(
        tenantSlug,
        {
          id: listingId,
          seller_id: listingRow.seller_id as string,
          title: listingRow.title as string,
          brand: listingRow.brand as string,
          model: listingRow.model as string,
        },
        { type: 'sold' },
      );
    }

    const { data: orderRow } = await supabase
      .from('market_orders')
      .select('order_ref')
      .eq('id', orderId)
      .maybeSingle();

    if (tradeId) {
      for (const user_id of [sellerId, existing.buyer_id]) {
        await createNotification(supabase, {
          user_id,
          type: 'market_trade_completed',
          title: 'Trade update',
          body: 'Check payment and shipping details before you ship. Keep addresses out of chat.',
          data: { trade_id: tradeId, order_id: orderId, link: '/market/trade/' + tradeId },
        });
      }
    }
    if (sellerId && !tradeId) {
      await createNotification(supabase, {
        user_id: sellerId,
        type: 'market_listing_sold',
        title: 'Your pair sold!',
        body: `Your ${listingTitle} sold! Ship to buyer within 3 days.`,
        data: { order_id: orderId, listing_id: listingId },
      });
      const { data: sellerUser } = await supabase
        .from('users')
        .select('phone')
        .eq('id', sellerId)
        .maybeSingle();
      const sellerPhone = normalizePhone(sellerUser?.phone as string | null | undefined);
      if (sellerPhone) {
        void sendSms(
          sellerPhone,
          `Your ${listingTitle} sold on Guild Market. Ship to the buyer within 3 days.`,
          {
            admin: supabase,
            messageType: 'market_listing_sold',
            recipientId: sellerId,
          },
        );
      }
    }

    const buyerId = session.metadata.buyer_id;
    if (buyerId && !tradeId) {
      await createNotification(supabase, {
        user_id: buyerId,
        type: 'market_order_placed',
        title: 'Order placed',
        body: `Order placed — #${orderRow?.order_ref ?? 'MKT'}`,
        data: { order_id: orderId, link: `/market/orders/${orderId}` },
      });
    }

    if (buyerId && sellerId) {
      await findOrCreateThread(supabase, {
        threadType: 'order',
        tenantSlug: tenantSlug,
        participantIds: [buyerId, sellerId],
        listingId,
        orderId,
      });
    }
  }

  // A failed card attempt can still be retried in the same session.
  // Expiry is reconciled by the reservation cleanup after checking Stripe.
  return received();
}
