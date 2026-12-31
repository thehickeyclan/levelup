import { needsNewShippingQuote, shippingQuoteUnavailable } from '@/apps/mobile/lib/separate-shipping';
import { verifyTradeFees } from '@/lib/market/verify-trade-fees';
import { marketSellerPayout } from '@/lib/market/fees';
import { resolvePayoutRecipientId, validOrderRecipient } from '@/lib/market/seller';
import { offerSize } from '@/lib/market/checkout-state';
import { inventory } from '@/lib/market/reservation';
import { NextRequest, NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { parseListingSizeUs } from '@/lib/market/listing-sizes';
import { getStripeInstance } from '@/lib/stripe/webhooks';
import { publicOriginForStripeRedirect } from '@/lib/stripe-redirect-origin';
import {
  adoptLegacyHold,
  cancelPending,
  orderFields,
  reserveOrder,
  type HeldOrder,
} from '@/lib/market/reservation';

const fail = (error: string, status = 409) => NextResponse.json({ error }, { status });
export async function POST(req: NextRequest) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { tenant, user } = ctx;
  const admin = createAdminClient(tenant.slug);
  if (process.env.STRIPE_CHECKOUT_ENABLED !== 'true') return fail('Online payment is unavailable.', 503);
  const body = await req.json().catch(() => null);
  if (typeof body?.listingId !== 'string' || !body.listingId.trim()) return fail('Choose a listing.', 400);
  const listingId = body.listingId.trim(),
    buyer = user!.id;
  const origin = publicOriginForStripeRedirect((await headers()).get('host') || '', req);
  let order: HeldOrder | null = null;
  let created = false;
  try {
    let pending = admin
      .from('market_orders')
      .select(orderFields)
      .eq('tenant_slug', tenant.slug)
      .eq('buyer_id', buyer)
      .eq('listing_id', listingId)
      .eq('status', 'pending_payment');
    if (body.orderId) pending = pending.eq('id', body.orderId);
    const { data, error } = await pending.maybeSingle();
    if (error) return fail('Reopen this purchase from Orders.');
    order = data as HeldOrder | null;
    if (!order && body.orderId) return fail('This order is no longer payable.');
    if (!order) {
      if (needsNewShippingQuote(tenant.slug, false)) return fail(shippingQuoteUnavailable, 409);
      order = await reserveOrder(admin, tenant.slug, listingId, buyer, parseListingSizeUs(body.sizeUs));
      if (!order) return fail('This pair or size is unavailable. Check Orders for an existing reservation.');
      created = true;
    }
    const stripe = getStripeInstance(tenant.slug);
    const { data: listing } = await admin
      .from('market_listings')
      .select('title,seller_id,locked_buyer_id,locked_at,status,listing_type,price_cents,shipping_cents')
      .eq('id', listingId)
      .eq('tenant_slug', tenant.slug)
      .maybeSingle();
    if (!listing || listing.status !== 'active' || listing.seller_id !== order.seller_id)
      return fail('This pair is no longer reserved for this order.');
    const { data: offer, error: offerErr } = await admin
      .from('market_offers')
      .select('status,offer_type,accepted_trade_id,amount_cents,listing_id,buyer_id,message')
      .eq('tenant_slug', tenant.slug)
      .eq('accepted_order_id', order.id)
      .maybeSingle();
    if (offerErr || (offer && offer.status !== 'accepted')) return fail('Offer unavailable. Refresh Orders.');
    const sizeRows = await inventory(admin, listingId);
    if (
      order.seller_id === buyer ||
      order.amount_cents <= 0 ||
      order.shipping_cents !== (listing.shipping_cents ?? 0) ||
      marketSellerPayout(order) === null ||
      !(await validOrderRecipient(admin, listing.seller_id, order.payout_recipient_id)) ||
      (sizeRows.length ? !sizeRows.some((r) => r.size === Number(order!.size_us)) : order.size_us != null)
    )
      return fail('Order details changed. Please contact support.');
    if (offer) {
      if (
        offer.buyer_id !== buyer ||
        offer.listing_id !== listingId ||
        offer.amount_cents !== order.amount_cents ||
        !['cash', 'cash_and_trade'].includes(offer.offer_type) ||
        Boolean(offer.accepted_trade_id) !== (offer.offer_type === 'cash_and_trade') ||
        (offerSize(offer.message) && offerSize(offer.message) !== Number(order.size_us))
      )
        return fail('The offer terms changed.');
    } else if (
      (!created && !order.stripe_checkout_session_id) ||
      listing.listing_type !== 'sell' ||
      order.amount_cents !== listing.price_cents
    )
      return fail('Reopen this purchase from Orders.');
    const lifetime = offer ? (offer.accepted_trade_id ? 72 : 24) * 3600000 : 35 * 60000;
    if (Date.now() - Date.parse(order.created_at) >= lifetime)
      return fail('This reservation has ended. Refresh Orders.');
    if (offer?.offer_type === 'cash_and_trade') {
      if (!(await resolvePayoutRecipientId(admin, buyer)))
        return fail('This trade is not ready for payment.');
      const { data: trade } = await admin
        .from('market_trades')
        .select('id,expires_at,initiator_id,receiver_id,boot_amount_cents,initiator_stripe_session_id,receiver_stripe_session_id')
        .eq('tenant_slug', tenant.slug)
        .eq('id', offer.accepted_trade_id)
        .eq('initiator_id', buyer)
        .eq('receiver_id', listing.seller_id)
        .eq('receiver_listing_id', listingId)
        .eq('boot_amount_cents', order.amount_cents)
        .eq('initiator_fee_paid', true)
        .eq('receiver_fee_paid', true)
        .eq('status', 'fees_pending')
        .maybeSingle();
      if (!trade || Date.parse(trade.expires_at) <= Date.now() || (await verifyTradeFees(tenant.slug, trade)) !== 'clear')
        return fail('Both trade fees must be paid before the cash payment. Open the trade in Offers.');
    }
    const total = order.amount_cents + order.shipping_cents;
    if (
      (body.totalCents != null && body.totalCents !== total) ||
      (!body.orderId && !created && (offer || Number(body.sizeUs ?? 0) !== Number(order.size_us ?? 0)))
    ) {
      if (created) await cancelPending(admin, order);
      return fail('Your order changed. Review the amount and size in Orders before paying.');
    }
    const existing = order.stripe_checkout_session_id
      ? await stripe.checkout.sessions.retrieve(order.stripe_checkout_session_id)
      : null;
    if (listing.locked_buyer_id !== buyer || Date.parse(listing.locked_at) !== Date.parse(order.created_at)) {
      if (!(await adoptLegacyHold(admin, order, existing)))
        return fail('This pair is no longer reserved for this order.');
    }
    if (existing) {
      if (
        existing.status !== 'open' ||
        existing.metadata?.market_order_id !== order.id ||
        existing.amount_total !== total ||
        !existing.url
      )
        return fail('Check Orders for the payment status.');
      return NextResponse.json({ checkoutUrl: existing.url, orderRef: order.order_ref });
    }
    const metadata = {
      reservation: 'v2',
      app: 'guild-market',
      market_checkout: 'true',
      tenant_slug: tenant.slug,
      market_order_id: order.id,
      listing_id: listingId,
      buyer_id: buyer,
      seller_id: order.seller_id,
    };
    const item = (name: string, unit_amount: number) => ({
      price_data: { currency: 'usd', product_data: { name }, unit_amount },
      quantity: 1,
    });
    // Stripe allows 30 minutes to 24 hours. Short remaining windows are closed by the reservation sweep.
    const expiresAt = Math.floor((Date.parse(order.created_at) + lifetime) / 1000);
    const remaining = expiresAt - Date.now() / 1000;
    const session = await stripe.checkout.sessions.create(
      {
        ...(remaining > 1860 && remaining <= 86400 ? { expires_at: expiresAt } : {}),
        mode: 'payment',
        shipping_address_collection: { allowed_countries: ['US'] },
        line_items: [
          item(
            (listing.title || 'Guild Market pair') + (order.size_us ? ' · US ' + order.size_us : ''),
            order.amount_cents
          ),
          ...(order.shipping_cents ? [item('Shipping', order.shipping_cents)] : []),
        ],
        payment_intent_data: { metadata },
        metadata,
        success_url: origin + '/market/orders/' + order.id + '?return=1',
        cancel_url: origin + '/market/listing/' + listingId + '/checkout?order=' + order.id,
      },
      { idempotencyKey: 'guild-order-' + order.id }
    );
    if (!session.url) throw new Error('Missing session');
    const saved = await admin
      .from('market_orders')
      .update({ stripe_checkout_session_id: session.id })
      .eq('tenant_slug', tenant.slug)
      .eq('id', order.id)
      .eq('status', 'pending_payment')
      .is('stripe_checkout_session_id', null)
      .select('id')
      .maybeSingle();
    if (!saved.data) {
      const check = await admin
        .from('market_orders')
        .select('id')
        .eq('tenant_slug', tenant.slug)
        .eq('id', order.id)
        .eq('status', 'pending_payment')
        .eq('stripe_checkout_session_id', session.id)
        .maybeSingle();
      if (!check.data) {
        if (!check.error) await stripe.checkout.sessions.expire(session.id);
        throw new Error('Unable to attach session');
      }
    }
    return NextResponse.json({ checkoutUrl: session.url, orderRef: order.order_ref });
  } catch {
    if (order && created) await cancelPending(admin, order).catch(() => false);
    return fail('Checkout could not start. Check Orders before retrying.', 503);
  }
}
