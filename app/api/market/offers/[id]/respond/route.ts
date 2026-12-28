import { parseNotificationPreferences } from '@/lib/notification-preferences';
import { minimum } from '@/lib/market/offer-minimum';
import { chatMembers } from '@/lib/market/listing-dm';
import { listingAllowsCashOffer, listingAllowsTradeOffer } from '@/lib/market/accepts-offers';
import type { Revision } from '@/apps/mobile/lib/negotiation';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { calcMarketFees } from '@/lib/market/fees';
import { offerSize } from '@/lib/market/checkout-state';

import { createNotification } from '@/lib/notifications';
import { findOrCreateThread } from '@/lib/guild-messaging';

import { normalizePhone, sendSms } from '@/lib/twilio';

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { tenant, user } = ctx;
  const admin = createAdminClient(tenant.slug);
  const { id: offerId } = await params;

  const body = (await req.json().catch(() => ({}))) as {
    action?: 'accept' | 'decline' | 'counter';
    version?: string;
    amount?: number;
  };
  if (body.action !== 'accept' && body.action !== 'decline' && body.action !== 'counter') {
    return NextResponse.json({ error: 'Choose Accept, Decline or Counter' }, { status: 400 });
  }

  // listing_id and trade_listing_id both FK market_listings — must disambiguate.
  const { data: offer, error: offerErr } = await admin
    .from('market_offers')
    .select(
      `
      *,
      market_listings!listing_id!inner(id, tenant_slug, locked_buyer_id, seller_id, title, brand, model, shipping_cents, condition, status, listing_type, accepts_offers,open_to_trade,price_cents)
    `,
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
    listing_type: string;
    price_cents: number | null;
    accepts_offers: boolean;
    open_to_trade: boolean;
    status: string;
  } | null;

  const history: Revision[] = offer.revisions ?? [];
  const buyerTurn = history.length % 2 === 1;
  if (!listing || (buyerTurn ? offer.buyer_id : listing.seller_id) !== user!.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (offer.status !== 'pending') {
    return NextResponse.json({ error: 'Offer already handled' }, { status: 400 });
  }
  if ((history.length || body.version || body.action === 'counter') && body.version !== offer.expires_at)
    return NextResponse.json(
      { error: 'Terms changed. Review the latest offer in Messages.' },
      { status: 409 },
    );
  const other = buyerTurn ? listing.seller_id : offer.buyer_id;
  if (body.action !== 'decline') {
    try {
      await chatMembers(admin, offer.buyer_id, listing.seller_id);
    } catch {
      return NextResponse.json({ error: 'This negotiation is unavailable.' }, { status: 403 });
    }
  }
  const expiresAtRaw = (offer as { expires_at?: string | null }).expires_at;
  if (expiresAtRaw && new Date(expiresAtRaw).getTime() <= Date.now()) {
    await admin
      .from('market_offers')
      .update({ status: 'expired' })
      .eq('id', offerId)
      .eq('tenant_slug', tenant.slug)
      .eq('expires_at', offer.expires_at)
      .eq('status', 'pending');
    return NextResponse.json(
      { error: 'This offer expired — ask the buyer to send a new one.' },
      { status: 400 },
    );
  }

  const listingTitle = listing.title || [listing.brand, listing.model].filter(Boolean).join(' ') || 'listing';

  if (body.action === 'decline') {
    const { data: declined, error } = await admin
      .from('market_offers')
      .update({ status: 'declined' })
      .eq('id', offerId)
      .eq('tenant_slug', tenant.slug)
      .eq('status', 'pending')
      .eq('expires_at', offer.expires_at)
      .select('id')
      .maybeSingle();
    if (error || !declined)
      return NextResponse.json({ error: 'Offer changed. Refresh to check it.' }, { status: 409 });
    try {
      await chatMembers(admin, offer.buyer_id, listing.seller_id);
    } catch {
      return NextResponse.json({ success: true, status: 'declined' });
    }
    await createNotification(admin, {
      user_id: other,
      type: 'market_offer_response',
      title: 'Offer update',
      body: `The offer on ${listingTitle} was declined.`,
      skipPush: buyerTurn,
      data: { listingId: offer.listing_id, offerId, link: `/market/listing/${offer.listing_id}` },
    });
    return NextResponse.json({ success: true, status: 'declined' });
  }

  if (listing.status !== 'active' || listing.locked_buyer_id) {
    return NextResponse.json({ error: 'This pair is no longer available.' }, { status: 409 });
  }
  if (
    (offer.offer_type !== 'trade' && !listingAllowsCashOffer(listing)) ||
    (offer.offer_type !== 'cash' && !listingAllowsTradeOffer(listing))
  )
    return NextResponse.json({ error: 'Seller settings changed.' }, { status: 409 });
  if (body.action === 'counter') {
    const next = body.amount;
    if (!Array.isArray(offer.revisions) || !listingAllowsCashOffer(listing) || history.length >= 50)
      return NextResponse.json({ error: 'Counteroffers unavailable.' }, { status: 409 });
    if (
      typeof next !== 'number' ||
      !Number.isSafeInteger(next) ||
      next < 100 ||
      next > 2147483647 ||
      next === offer.amount_cents
    )
      return NextResponse.json({ error: 'Enter a different amount of at least $1.' }, { status: 400 });
    if (!offer.trade_listing_id) {
      const floor = await minimum(admin, tenant.slug, listing.seller_id, listing.id);
      if (floor.cents && next < floor.cents)
        return NextResponse.json({ error: 'Below the private minimum.' }, { status: 422 });
    }
    const now = new Date();
    const { data: changed } = await admin
      .from('market_offers')
      .update({
        amount_cents: next,
        offer_type: offer.trade_listing_id ? 'cash_and_trade' : 'cash',
        revisions: [
          ...history,
          { seller: buyerTurn, amount: offer.amount_cents ?? 0, at: now.toISOString() },
        ],
        expires_at: new Date(
          now.getTime() + 86400000 + (now.getTime() + 86400000 === Date.parse(offer.expires_at) ? 1 : 0),
        ).toISOString(),
      })
      .eq('tenant_slug', tenant.slug)
      .eq('id', offerId)
      .eq('status', 'pending')
      .eq('expires_at', offer.expires_at)
      .gt('expires_at', now.toISOString())
      .select('id')
      .maybeSingle();
    if (!changed)
      return NextResponse.json({ error: 'Offer changed. Refresh and try again.' }, { status: 409 });
    const { data: thread } = await admin
      .from('guild_threads')
      .select('id')
      .eq('tenant_slug', tenant.slug)
      .eq('thread_type', 'offer')
      .eq('is_public', false)
      .eq('offer_id', offerId)
      .eq('listing_id', listing.id)
      .maybeSingle();
    await createNotification(admin, {
      user_id: other,
      skipPush: true,
      type: 'market_offer_response',
      title: 'Counteroffer',
      body: 'Review the new terms for ' + listingTitle + '.',
      data: {
        listingId: listing.id,
        offerId,
        thread_id: thread?.id,
        link: thread ? '/messages?thread=' + thread.id : '/market/offers',
      },
    });
    return NextResponse.json({ success: true, status: 'pending' });
  }
  const offerType = offer.offer_type as string;
  // Check the proposed pair before creating an order for cash plus trade.
  if (offerType === 'trade' || offerType === 'cash_and_trade') {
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
  // All inventory, size, trade, order and offer writes share one transaction.
  const { data: won, error: conflict } = await admin.rpc('gm_accept', {
    p_tenant: tenant.slug,
    p_id: offerId,
    p_actor: user!.id,
    p_version: offer.expires_at,
    p_fee: calcMarketFees(amount).feeCents,
    p_size: offerSize(offer.message),
  });
  if (conflict || !won || (!won.orderId && !won.tradeId))
    return NextResponse.json(
      { error: 'This offer changed or the pair is unavailable. Refresh to review.' },
      { status: 409 },
    );
  acceptedOrderId = won.orderId;
  acceptedTradeId = won.tradeId;
  if (acceptedTradeId) redirectUrl = buyerRedirectUrl = '/market/trade/' + acceptedTradeId;
  else if (acceptedOrderId) {
    redirectUrl = '/market/orders/' + acceptedOrderId;
    buyerRedirectUrl = '/market/listing/' + listing.id + '/checkout?order=' + acceptedOrderId;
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
    .select('first_name, phone,notification_preferences')
    .eq('id', other)
    .maybeSingle();

  const buyerName = buyerRow?.first_name?.trim() || 'Buyer';

  await createNotification(admin, {
    user_id: other,
    type: 'market_offer_response',
    title: 'Offer accepted',
    body: buyerTurn
      ? 'Your counteroffer was accepted. Open the deal for next steps.'
      : `Your offer on ${listingTitle} was accepted.`,
    skipPush: buyerTurn,
    data: {
      listingId: offer.listing_id,
      offerId,
      link: (buyerTurn ? redirectUrl : buyerRedirectUrl) ?? `/market/listing/${offer.listing_id}`,
    },
  });

  const buyerPhone = normalizePhone(buyerRow?.phone as string | null | undefined);
  if (
    buyerPhone &&
    buyerRow?.notification_preferences &&
    parseNotificationPreferences(buyerRow.notification_preferences).messaging_sms &&
    !parseNotificationPreferences(buyerRow.notification_preferences).sms_opted_out &&
    !buyerTurn
  ) {
    void sendSms(
      buyerPhone,
      `Your offer on ${listingTitle} was accepted. Open Guild Market to complete next steps.`,
      {
        admin,
        messageType: 'market_offer_accepted',
        recipientId: offer.buyer_id as string,
        recipientLabel: buyerName,
      },
    );
  }

  return NextResponse.json({
    success: true,
    status: 'accepted',
    redirectUrl: buyerTurn ? buyerRedirectUrl : redirectUrl,
    buyerRedirectUrl,
  });
}
