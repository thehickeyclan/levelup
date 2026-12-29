import { verifyTradeFees } from '@/lib/market/verify-trade-fees';
import { progressSwap } from '@/apps/mobile/lib/swap';
import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { privateTradeThread } from '@/lib/market/trade-lifecycle';
import { formatSellerDisplayName } from '@/lib/market/seller';
import { mapTradeListingReview, TRADE_LISTING_REVIEW_SELECT } from '@/lib/market/trade-listing-review';

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { tenant, user } = ctx;
  const admin = tradeDb(tenant.slug);
  const { id } = await params;

  const { data: trade, error: tradeError } = await admin
    .from('market_trades')
    .select(
      `
      id, status, fulfillment, revision, boot_amount_cents, initiator_id, receiver_id,
      initiator_fee_paid, receiver_fee_paid, expires_at,
      initiator_listing_id, receiver_listing_id
    `,
    )
    .eq('tenant_slug', tenant.slug)
    .eq('id', id)
    .maybeSingle();

  if (tradeError) return NextResponse.json({ error: tradeError.message }, { status: 500 });
  if (!trade) return NextResponse.json({ error: 'Trade not found' }, { status: 404 });

  const { data: linked } = await admin
    .from('market_offers')
    .select('accepted_order_id')
    .eq('tenant_slug', tenant.slug)
    .eq('accepted_trade_id', id)
    .maybeSingle();
  const isInitiator = trade.initiator_id === user!.id;
  const isReceiver = trade.receiver_id === user!.id;
  if (!isInitiator && !isReceiver) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const [
    { data: initiatorUser },
    { data: receiverUser },
    { data: initiatorListing },
    { data: receiverListing },
  ] = await Promise.all([
    admin.from('users').select('first_name, last_name').eq('id', trade.initiator_id).maybeSingle(),
    admin.from('users').select('first_name, last_name').eq('id', trade.receiver_id).maybeSingle(),
    admin
      .from('market_listings')
      .select(TRADE_LISTING_REVIEW_SELECT)
      .eq('tenant_slug', tenant.slug)
      .eq('seller_id', trade.initiator_id)
      .eq('id', trade.initiator_listing_id)
      .maybeSingle(),
    admin
      .from('market_listings')
      .select(TRADE_LISTING_REVIEW_SELECT)
      .eq('tenant_slug', tenant.slug)
      .eq('seller_id', trade.receiver_id)
      .eq('id', trade.receiver_listing_id)
      .maybeSingle(),
  ]);

  if (!initiatorListing || !receiverListing) {
    return NextResponse.json({ error: 'Trade listings not found' }, { status: 404 });
  }

  const otherUser = isInitiator ? receiverUser : initiatorUser;
  const threadId = await privateTradeThread(admin, tenant.slug, trade);

  return NextResponse.json({
    trade: {
      order_id: linked?.accepted_order_id,
      id: trade.id,
      status: trade.status,
      fulfillment: trade.fulfillment,
      revision: trade.revision,
      boot_amount_cents: trade.boot_amount_cents ?? 0,
      initiator_fee_paid: trade.initiator_fee_paid === true,
      receiver_fee_paid: trade.receiver_fee_paid === true,
      viewer_side: isInitiator ? 'initiator' : 'receiver',
      viewer_fee_paid: isInitiator ? trade.initiator_fee_paid === true : trade.receiver_fee_paid === true,
      other_party_name: formatSellerDisplayName(
        otherUser?.first_name as string,
        otherUser?.last_name as string,
      ),
      initiator_name: formatSellerDisplayName(
        initiatorUser?.first_name as string,
        initiatorUser?.last_name as string,
      ),
      receiver_name: formatSellerDisplayName(
        receiverUser?.first_name as string,
        receiverUser?.last_name as string,
      ),
      expires_at: trade.expires_at ?? null,
      initiator_listing: mapTradeListingReview(
        initiatorListing as Parameters<typeof mapTradeListingReview>[0],
      ),
      receiver_listing: mapTradeListingReview(receiverListing as Parameters<typeof mapTradeListingReview>[0]),
      thread_id: threadId,
    },
  });
}

const tradeDb = (tenant: string) => createAdminClient(tenant);
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { id } = await params,
    body = await req.json().catch(() => null);
  const db = tradeDb(ctx.tenant.slug);
  const fail = (error: string) => NextResponse.json({ error }, { status: 409 });
  const { data: t } = await db
    .from('market_trades')
    .select(
      'id,initiator_id,receiver_id,revision,fulfillment,status,initiator_fee_paid,receiver_fee_paid,boot_amount_cents,initiator_stripe_session_id,receiver_stripe_session_id',
    )
    .eq('tenant_slug', ctx.tenant.slug)
    .eq('id', id)
    .maybeSingle();
  const side =
    t?.initiator_id === ctx.user.id ? 'initiator' : t?.receiver_id === ctx.user.id ? 'receiver' : null;
  if (
    !side ||
    !t ||
    t.status !== 'shipping' ||
    !t.initiator_fee_paid ||
    !t.receiver_fee_paid ||
    body?.revision !== t.revision
  )
    return fail('Trade unavailable or changed. Refresh to continue.');
  let change;
  try {
    change = progressSwap(t.fulfillment, side, body, new Date().toISOString());
  } catch (e) {
    return fail((e as Error).message);
  }
  if (change.status !== 'disputed') {
    const fees = await verifyTradeFees(ctx.tenant.slug, t);
    if (fees === 'retry') return fail('Unable to verify payment. Try again before shipping.');
    if (fees === 'hold') change = { status: 'disputed', fulfillment: t.fulfillment };
  }
  const { data } = await db
    .from('market_trades')
    .update({ ...change, revision: t.revision + 1 })
    .eq('tenant_slug', ctx.tenant.slug)
    .eq('id', id)
    .eq(side + '_id', ctx.user.id)
    .eq('status', 'shipping')
    .eq('revision', t.revision)
    .select('id')
    .maybeSingle();
  return data ? NextResponse.json({ ok: true }) : fail('Trade changed. Refresh to continue.');
}
