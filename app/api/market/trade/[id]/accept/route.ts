import { eligibleTradePair } from '@/lib/market/seller';
import { inventory, release } from '@/lib/market/reservation';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { createNotification } from '@/lib/notifications';
import { normalizePhone, sendSms } from '@/lib/twilio';

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { tenant, user } = ctx;
  const admin = createAdminClient(tenant.slug);
  const { id: tradeId } = await params;

  const { data: trade } = await admin
    .from('market_trades')
    .select(
      'id, receiver_id, initiator_id, status,expires_at,initiator_listing_id,receiver_listing_id,boot_amount_cents'
    )
    .eq('tenant_slug', tenant.slug)
    .eq('id', tradeId)
    .maybeSingle();

  if (!trade || trade.receiver_id !== user!.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }
  if (trade.status !== 'pending') {
    return NextResponse.json({ error: 'Trade is not pending' }, { status: 400 });
  }

  if (trade.boot_amount_cents || Date.parse(trade.expires_at) <= Date.now())
    return NextResponse.json({ error: 'Send a new offer from the listing.' }, { status: 409 });
  if (!(await eligibleTradePair(admin, trade.initiator_id, trade.receiver_id))) {
    return NextResponse.json({ error: 'This trade is not ready for payment.' }, { status: 409 });
  }
  const locked: string[] = [];
  const stamp = new Date().toISOString();
  try {
    for (const id of [trade.initiator_listing_id, trade.receiver_listing_id].sort()) {
      const pair = await admin
        .from('market_listings')
        .update({ locked_buyer_id: trade.initiator_id, locked_at: stamp })
        .eq('tenant_slug', tenant.slug)
        .eq('status', 'active')
        .eq('id', id)
        .eq('seller_id', id === trade.initiator_listing_id ? trade.initiator_id : trade.receiver_id)
        .is('locked_buyer_id', null)
        .select('id')
        .maybeSingle();
      if (!pair.data) throw Error('Unavailable');
      locked.push(id);
      const sizes = await inventory(admin, id);
      if (sizes.length && sizes.reduce((n, r) => n + r.qty, 0) !== 1) throw Error('Individual pairs only');
    }
    const accepted = await admin
      .from('market_trades')
      .update({ status: 'receiver_accepted' })
      .eq('tenant_slug', tenant.slug)
      .eq('id', tradeId)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle();
    if (!accepted.data) throw Error('Unavailable');
  } catch {
    for (const id of locked) await release(admin, tenant.slug, id, trade.initiator_id, stamp);
    return NextResponse.json({ error: 'Check that both pairs are available.' }, { status: 409 });
  }
  const { data: initiator } = await admin
    .from('users')
    .select('phone, first_name')
    .eq('id', trade.initiator_id)
    .maybeSingle();

  await createNotification(admin, {
    user_id: trade.initiator_id,
    type: 'market_trade_accepted',
    title: 'Trade accepted',
    body: 'Your trade offer was accepted. Pay the Guild trade fee to complete.',
    data: { trade_id: tradeId, link: `/market/trade/${tradeId}` },
  });

  const phone = normalizePhone(initiator?.phone as string | null | undefined);
  if (phone) {
    void sendSms(
      phone,
      'Your Guild Market trade was accepted. Pay the Guild trade fee in the app to complete.',
      {
        admin,
        messageType: 'market_trade_accepted',
        recipientId: trade.initiator_id as string,
      }
    );
  }

  return NextResponse.json({ success: true });
}
