import { cancelPending, orderFields, type HeldOrder } from '@/lib/market/reservation';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { tenants } from '@/config/tenants';
import { getStripeInstance } from '@/lib/stripe/webhooks';
import { terminateActiveTrade, type TradeLifecycleRow } from '@/lib/market/trade-lifecycle';

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get('authorization');
  const querySecret = req.nextUrl.searchParams.get('secret');
  if (process.env.NODE_ENV === 'production') {
    const ok = secret && (auth === `Bearer ${secret}` || querySecret === secret);
    if (!ok) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const results: Record<
    string,
    {
      locksReleased: number;
      ordersCancelled: number;
      tradesExpired: number;
      tradeFeeWindowsExpired: number;
      offersExpired: number;
      draftsDeleted: number;
    }
  > = {};

  for (const slug of Object.keys(tenants)) {
    const admin = createAdminClient(slug);
    let locksReleased = 0;
    let ordersCancelled = 0;
    let tradesExpired = 0;
    let tradeFeeWindowsExpired = 0;
    let offersExpired = 0;
    let draftsDeleted = 0;

    const stripe = getStripeInstance(slug);
    // Do not clear locks by age alone. Close the matching payment session first.
    const { data: staleOrders } = await admin
      .from('market_orders')
      .select(orderFields)
      .eq('tenant_slug', slug)
      .eq('status', 'pending_payment')
      .lt('created_at', new Date(Date.now() - 35 * 60000).toISOString())
      .order('created_at')
      .order('id')
      .limit(100);
    for (const order of (staleOrders ?? []) as HeldOrder[]) {
      try {
        const { data: offer, error } = await admin
          .from('market_offers')
          .select('accepted_trade_id')
          .eq('tenant_slug', slug)
          .eq('accepted_order_id', order.id)
          .maybeSingle();
        if (
          error ||
          offer?.accepted_trade_id ||
          (offer && Date.now() - Date.parse(order.created_at) < 86400000)
        )
          continue;
        if (await cancelPending(admin, order, stripe)) {
          locksReleased++;
          ordersCancelled++;
        }
      } catch {
        console.error('Market reservation needs review', order.id);
      }
    }
    const { data: expiredTrades } = await admin
      .from('market_trades')
      .select('id')
      .eq('tenant_slug', slug)
      .eq('status', 'pending')
      .lt('created_at', new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString())
      .order('id')
      .limit(100);

    if (expiredTrades?.length) {
      await admin
        .from('market_trades')
        .update({ status: 'expired' })
        .eq('tenant_slug', slug)
        .eq('status', 'pending')
        .lt('expires_at', new Date().toISOString())
        .in(
          'id',
          expiredTrades.map((t) => t.id),
        );
      tradesExpired = expiredTrades.length;
    }

    const { data: staleFeeTrades } = await admin
      .from('market_trades')
      .select(
        `
        id,tenant_slug, initiator_id, receiver_id,
        initiator_listing_id, receiver_listing_id,
        initiator_fee_paid, receiver_fee_paid,
        initiator_stripe_session_id, receiver_stripe_session_id
      `,
      )
      .eq('tenant_slug', slug)
      .in('status', ['receiver_accepted', 'fees_pending'])
      .lt('expires_at', new Date().toISOString())
      .order('id')
      .limit(100);

    for (const trade of staleFeeTrades ?? []) {
      try {
        await terminateActiveTrade(admin, stripe, trade as TradeLifecycleRow, {
          finalStatus: 'expired',
        });
        tradeFeeWindowsExpired += 1;
      } catch {
        console.error('Trade needs reconciliation', trade.id);
      }
    }

    const { data: expiredOffers } = await admin
      .from('market_offers')
      .select('id')
      .eq('tenant_slug', slug)
      .eq('status', 'pending')
      .lt('expires_at', new Date().toISOString())
      .order('id')
      .limit(100);

    if (expiredOffers?.length) {
      await admin
        .from('market_offers')
        .update({ status: 'expired' })
        .eq('tenant_slug', slug)
        .eq('status', 'pending')
        .lt('expires_at', new Date().toISOString())
        .in(
          'id',
          expiredOffers.map((o) => o.id),
        );
      offersExpired = expiredOffers.length;
    }

    const { data: staleDrafts } = await admin
      .from('market_listings')
      .select('id')
      .eq('tenant_slug', slug)
      .eq('status', 'draft')
      .lt('created_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
      .order('id')
      .limit(100);

    if (staleDrafts?.length) {
      const draftIds = staleDrafts.map((d) => d.id);
      const { data: withImages } = await admin
        .from('market_listing_images')
        .select('listing_id')
        .in('listing_id', draftIds);
      const hasImage = new Set((withImages ?? []).map((i) => i.listing_id as string));
      const toDelete = draftIds.filter((id) => !hasImage.has(id));
      if (toDelete.length) {
        await admin.from('market_listings').delete().in('id', toDelete);
        draftsDeleted = toDelete.length;
      }
    }

    results[slug] = {
      locksReleased,
      ordersCancelled,
      tradesExpired,
      tradeFeeWindowsExpired,
      offersExpired,
      draftsDeleted,
    };
  }

  return NextResponse.json({ ok: true, results });
}
