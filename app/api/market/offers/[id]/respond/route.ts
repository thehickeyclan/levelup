import { hasQuoteMarker, quoteRequired, nonbindingOfferNotice } from '@/apps/mobile/lib/separate-shipping';
import { eligibleTradePair } from '@/lib/market/seller';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { cancelPending, reserveOrder, inventory, release, type HeldOrder } from '@/lib/market/reservation';
import { offerSize } from '@/lib/market/checkout-state';

import { createNotification } from '@/lib/notifications';
import { acceptedPurchase } from '@/lib/market/accepted-purchase';
import { sendTransactionalEmail } from '@/lib/email/send-transactional';
import { findOrCreateThread } from '@/lib/guild-messaging';

import { normalizePhone, sendSms } from '@/lib/twilio';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { tenant, user } = ctx;
  const admin = createAdminClient(tenant.slug);
  const { id: offerId } = await params;

  const body = (await req.json().catch(() => ({}))) as { action?: 'accept' | 'decline' };
  if (body.action !== 'accept' && body.action !== 'decline') {
    return NextResponse.json({ error: 'action must be accept or decline' }, { status: 400 });
  }

  // Requires #81. Keep the server-side projection limited to offer terms and authorization.
  const { data: offer, error: offerErr } = await admin
    .from('market_offers')
    .select(
      `
      id, buyer_id, listing_id, status, offer_type, amount_cents, trade_listing_id, message, expires_at,
      postage_policy, manual_buy_now,
      market_listings!listing_id!inner(id, tenant_slug, locked_buyer_id, seller_id, title, brand, model, shipping_cents, condition, status)
    `
    )
    .eq('tenant_slug', tenant.slug)
    .eq('market_listings.tenant_slug', tenant.slug)
    .eq('id', offerId)
    .maybeSingle();

  if (offerErr) {
    console.error('offer respond lookup:', offerErr);
    return NextResponse.json({ error: 'Could not load offer' }, { status: 500 });
  }
  if (!offer) return NextResponse.json({ error: 'Offer not found' }, { status: 404 });

  const listingRaw = offer.market_listings;
  const listing = (Array.isArray(listingRaw) ? listingRaw[0] : listingRaw) as {
    id: string;
    locked_buyer_id: string | null;
    seller_id: string;
    title: string;
    brand: string;
    model: string;
    shipping_cents: number;
    condition: string;
    status: string;
  } | null;

  if (!listing || listing.seller_id !== user!.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  const requiresQuote=quoteRequired(offer.status,offer.message);
  // A stale status cannot turn a nonbinding proposal into an agreed price.
  // Future manual orders must use their own reservation RPC.
  const protectedTerms = tenant.slug === 'guild' &&
    (hasQuoteMarker(offer.message) || offer.postage_policy != null || offer.manual_buy_now === true);
  if ((requiresQuote || protectedTerms) && body.action==='accept') return NextResponse.json({error:nonbindingOfferNotice},{status:409});
  if (offer.status !== 'pending' && !requiresQuote) {
    return NextResponse.json({ error: 'Offer already handled' }, { status: 400 });
  }
  // 48-hour offers are binding only while live — expired ones can't be accepted.
  const expiresAtRaw = (offer as { expires_at?: string | null }).expires_at;
  if (expiresAtRaw && new Date(expiresAtRaw).getTime() < Date.now()) {
    await admin.from('market_offers').update({ status: 'expired' }).eq('tenant_slug',tenant.slug).eq('id', offerId).eq('status', offer.status);
    return NextResponse.json(
      { error: 'This offer expired — ask the buyer to send a new one.' },
      { status: 400 }
    );
  }

  const listingTitle = listing.title || [listing.brand, listing.model].filter(Boolean).join(' ') || 'listing';

  if (body.action === 'decline') {
    const { data: declined, error } = await admin
      .from('market_offers')
      .update({ status: 'declined' })
      .eq('id', offerId)
      .eq('tenant_slug', tenant.slug)
      .eq('status', offer.status)
      .select('id')
      .maybeSingle();
    if (error || !declined)
      return NextResponse.json({ error: 'Offer changed. Refresh to check it.' }, { status: 409 });
    await createNotification(admin, {
      user_id: offer.buyer_id as string,
      type: 'market_offer_response',
      title: 'Offer update',
      body: `Your offer on ${listingTitle} was not accepted.`,
      data: { listingId: offer.listing_id, offerId, link: `/market/listing/${offer.listing_id}` },
    });
    return NextResponse.json({ success: true, status: 'declined' });
  }

  if (listing.status !== 'active' || listing.locked_buyer_id) {
    return NextResponse.json({ error: 'This pair is no longer available.' }, { status: 409 });
  }
  const offerType = offer.offer_type as string;
  // Check the proposed pair before creating an order for cash plus trade.
  if (offerType === 'trade' || offerType === 'cash_and_trade') {
    if (!(await eligibleTradePair(admin, offer.buyer_id, listing.seller_id))) {
      return NextResponse.json({ error: 'This trade is not ready for payment.' }, { status: 409 });
    }
    if (!offer.trade_listing_id) return NextResponse.json({ error: 'Trade pair missing.' }, { status: 409 });
    const { data: available } = await admin
      .from('market_listings')
      .select('id')
      .eq('tenant_slug', tenant.slug)
      .eq('id', offer.trade_listing_id)
      .eq('seller_id', offer.buyer_id)
      .eq('status', 'active')
      .is('locked_buyer_id', null)
      .maybeSingle();
    if (!available)
      return NextResponse.json({ error: 'The trade pair is no longer available.' }, { status: 409 });
  }
  let redirectUrl: string | null = null;
  let buyerRedirectUrl: string | null = null;
  let acceptedOrderId: string | null = null;
  let acceptedTradeId: string | null = null;

  const cash = offerType === 'cash' || offerType === 'cash_and_trade';
  const trade = offerType === 'trade' || offerType === 'cash_and_trade';
  const amount = Number(offer.amount_cents ?? 0);
  if ((!cash && !trade) || (cash && (!Number.isSafeInteger(amount) || amount < 100)))
    return NextResponse.json({ error: 'Invalid offer.' }, { status: 400 });
  if (process.env.STRIPE_CHECKOUT_ENABLED !== 'true')
    return NextResponse.json({ error: 'Online payment is unavailable.' }, { status: 503 });
  let order: HeldOrder | null = null;
  const held: string[] = [];
  const stamp = new Date().toISOString();
  try {
    if (trade) {
      for (const id of (cash
        ? [offer.trade_listing_id]
        : [offer.trade_listing_id, offer.listing_id]
      ).sort()) {
        const { data: locked } = await admin
          .from('market_listings')
          .update({ locked_buyer_id: offer.buyer_id, locked_at: stamp })
          .eq('tenant_slug', tenant.slug)
          .eq('id', id)
          .eq('seller_id', id === offer.listing_id ? listing.seller_id : offer.buyer_id)
          .eq('status', 'active')
          .is('locked_buyer_id', null)
          .select('id')
          .maybeSingle();
        if (!locked) throw Error('Unavailable');
        held.push(id);
        const stock = await inventory(admin, id);
        if (stock.length && stock.reduce((n, r) => n + r.qty, 0) !== 1) throw Error('Single pairs only');
      }
    }
    if (cash) {
      order = await reserveOrder(admin, tenant.slug, listing.id, offer.buyer_id, offerSize(offer.message), {
        amount,
        seller: listing.seller_id,
        trade,
      });
      if (!order) throw Error('Unavailable');
      acceptedOrderId = order.id;
      buyerRedirectUrl = '/market/listing/' + listing.id + '/checkout?order=' + order.id;
      redirectUrl = '/market/orders/' + order.id;
    }
    if (trade) {
      const { data: deal } = await admin
        .from('market_trades')
        .insert({
          tenant_slug: tenant.slug,
          initiator_id: offer.buyer_id,
          receiver_id: listing.seller_id,
          initiator_listing_id: offer.trade_listing_id,
          receiver_listing_id: listing.id,
          boot_amount_cents: cash ? amount : 0,
          status: 'receiver_accepted',
          expires_at: new Date(Date.now() + 72 * 3600000).toISOString(),
          message: offer.message,
        })
        .select('id')
        .single();
      if (!deal) throw Error('Unavailable');
      acceptedTradeId = deal.id;
      redirectUrl = buyerRedirectUrl = '/market/trade/' + deal.id;
    }
    const { data: accepted, error: acceptError } = await admin
      .from('market_offers')
      .update({ status: 'accepted', accepted_order_id: acceptedOrderId, accepted_trade_id: acceptedTradeId })
      .eq('tenant_slug', tenant.slug)
      .eq('id', offerId)
      .eq('status', 'pending')
      .gt('expires_at', new Date().toISOString())
      .select('id')
      .maybeSingle();
    if (acceptError || !accepted) throw Error('Changed');
  } catch {
    if (acceptedTradeId)
      await admin.from('market_trades').delete().eq('tenant_slug', tenant.slug).eq('id', acceptedTradeId);
    if (order) await cancelPending(admin, order);
    for (const id of held) await release(admin, tenant.slug, id, offer.buyer_id, stamp);
    return NextResponse.json(
      { error: 'Check availability and size. Trade only individual pairs. Refresh and try again.' },
      { status: 409 }
    );
  }
  if (acceptedTradeId)
    await findOrCreateThread(admin, {
      threadType: 'trade',
      tenantSlug: tenant.slug,
      participantIds: [offer.buyer_id, listing.seller_id],
      listingId: listing.id,
      tradeId: acceptedTradeId,
    }).catch(() => null);
  await admin
    .from('market_offers')
    .update({ status: 'declined' })
    .eq('listing_id', offer.listing_id)
    .eq('tenant_slug', tenant.slug)
    .eq('status', 'pending')
    .neq('id', offerId);

  const { data: buyerRow } = await admin
    .from('users')
    .select('first_name, phone')
    .eq('id', offer.buyer_id)
    .maybeSingle();

  const buyerName = buyerRow?.first_name?.trim() || 'Buyer';

  // Only the winning pending→accepted transition reaches this block.
  // Trade settlement still follows the existing trade route.
  const purchase = cash && !trade && order ? acceptedPurchase(order) : null;
  await createNotification(admin, {
    user_id: offer.buyer_id as string,
    type: 'market_offer_response',
    title: 'Offer accepted',
    requireInsert: !!purchase,
    body: purchase?.body ?? `Your offer on ${listingTitle} was accepted.`,
    data: {
      listingId: offer.listing_id,
      offerId,
      link: purchase?.link ?? buyerRedirectUrl ?? `/market/listing/${offer.listing_id}`,
      ...(purchase ? { action: purchase.action, order_id: order!.id, payment_deadline: purchase.deadline } : {}),
    },
  }).catch(() => { console.warn('[market acceptance] notification attempt failed'); });

  // Only verified auth contacts receive the order-specific payment prompt.
  // Existing generic SMS remains unchanged for unverified profile phone numbers.
  const recipient = purchase && order
    ? await admin.auth.admin.getUserById(order.buyer_id).then(result =>
        !result.error && result.data?.user?.id === order!.buyer_id ? result.data.user : null
      ).catch(() => null)
    : null;
  const buyerPhone = normalizePhone(buyerRow?.phone as string | null | undefined);
  if (buyerPhone) {
    const verifiedPhone = !!recipient?.phone_confirmed_at && normalizePhone(recipient.phone) === buyerPhone;
    const sms = sendSms(
      buyerPhone,
      purchase && verifiedPhone ? purchase.sms : `Your offer on ${listingTitle} was accepted. Open Guild Market to complete next steps.`,
      {
        admin,
        messageType: 'market_offer_accepted',
        recipientId: offer.buyer_id as string,
        recipientLabel: buyerName,
      }
    ).catch(() => false);
    if (purchase) await sms;
    else void sms;
  }

  if (purchase && order) {
    // Single post-commit attempt, never a backfill or resend.
    try {
      if (recipient?.email_confirmed_at && recipient.email) {
        const sent = await sendTransactionalEmail({
          to: recipient.email,
          subject: purchase.subject,
          html: purchase.html,
          text: purchase.text,
          idempotencyKey: 'guild-market-acceptance-' + order.id,
          omitProviderDetails: true,
        });
        console.info('[market acceptance email]', { orderId: order.id, outcome: sent.ok ? 'provider_accepted' : sent.skipped ? 'skipped' : 'failed' });
      } else {
        console.info('[market acceptance email]', { orderId: order.id, outcome: 'no_verified_email' });
      }
    } catch {
      console.warn('[market acceptance email] attempt failed', { orderId: order.id });
    }
  }

  return NextResponse.json({
    success: true,
    status: 'accepted',
    redirectUrl,
    buyerRedirectUrl,
  });
}
