import { verifyTradeFees } from '@/lib/market/verify-trade-fees';
import { linkedTrade } from '@/lib/market/order-access';
import { getStripeInstance } from '@/lib/stripe/webhooks';
import { marketSellerPayout } from '@/lib/market/fees';
import { validOrderRecipient } from '@/lib/market/seller';
import { NextRequest, NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantByDomain } from '@/config/tenants';

export async function POST(req: NextRequest, { params }: { params: Promise<{ orderId: string }> }) {
  const headersList = await headers();
  const host = headersList.get('host') || '';
  const tenant = getTenantByDomain(host);
  if (!tenant) return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });

  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: userData } = await supabase.from('users').select('role').eq('id', user.id).single();
  if (userData?.role !== 'admin') {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const { orderId } = await params;
  const admin = createAdminClient(tenant.slug);
  const now = new Date().toISOString();
  const body = (await req.json().catch(() => ({}))) as {
    method?: string;
    reference?: string;
    note?: string;
    amountCents?: number;
    verifyOnly?: boolean;
  };

  const method = (body.method || 'other').trim().toLowerCase();
  const allowedMethods = new Set(['venmo', 'zelle', 'cash', 'check', 'other']);
  const seller_payout_method = allowedMethods.has(method) ? method : 'other';
  const seller_payout_reference = body.reference?.trim() || null;
  const seller_payout_note = body.note?.trim() || null;

  if (body.verifyOnly !== true && !seller_payout_reference)
    return NextResponse.json({ error: 'Record a payment reference.' }, { status: 400 });
  const { data: order } = await admin
    .from('market_orders')
    .select(
      'buyer_id,listing_id,stripe_payment_intent_id,amount_cents,shipping_cents,platform_fee_cents,seller_payout_cents,seller_id,payout_recipient_id,delivered_at',
    )
    .eq('tenant_slug', tenant.slug)
    .eq('id', orderId)
    .eq('status', 'completed')
    .is('seller_paid_at', null)
    .maybeSingle();
  const due = order && marketSellerPayout(order);
  if (
    !order?.stripe_payment_intent_id ||
    !order.delivered_at ||
    due == null ||
    body.amountCents !== due ||
    !(await validOrderRecipient(admin, order.seller_id, order.payout_recipient_id))
  )
    return NextResponse.json({ error: 'Verify delivery, seller and payout first.' }, { status: 409 });
  const linked = await linkedTrade(admin, tenant.slug, orderId);
  if (linked.error) return NextResponse.json({ error: 'Check trade status.' }, { status: 409 });
  if (linked.data?.accepted_trade_id) {
    const { data: swap } = await admin
      .from('market_trades')
      .select(
        'id,fulfillment,initiator_id,receiver_id,boot_amount_cents,initiator_stripe_session_id,receiver_stripe_session_id',
      )
      .eq('tenant_slug', tenant.slug)
      .eq('id', linked.data.accepted_trade_id)
      .eq('receiver_id', order.seller_id)
      .eq('initiator_id', order.buyer_id)
      .eq('receiver_listing_id', order.listing_id)
      .eq('boot_amount_cents', order.amount_cents)
      .eq('initiator_fee_paid', true)
      .eq('receiver_fee_paid', true)
      .eq('status', 'completed')
      .maybeSingle();
    if (
      swap?.fulfillment?.issue ||
      !swap?.fulfillment?.initiator?.received ||
      !swap.fulfillment.receiver?.received ||
      (await verifyTradeFees(tenant.slug, swap)) !== 'clear'
    )
      return NextResponse.json(
        { error: 'Manual review required. Verify both trade deliveries before payout.' },
        { status: 409 },
      );
  }
  const pi = await getStripeInstance(tenant.slug).paymentIntents.retrieve(order.stripe_payment_intent_id, {
    expand: ['latest_charge'],
  });
  const charge = pi.latest_charge;
  if (
    pi.metadata?.market_order_id !== orderId ||
    pi.metadata?.tenant_slug !== tenant.slug ||
    pi.status !== 'succeeded' ||
    pi.currency !== 'usd' ||
    pi.amount_received !== order.amount_cents + order.shipping_cents ||
    !charge ||
    typeof charge === 'string' ||
    charge.disputed ||
    charge.amount_refunded
  )
    return NextResponse.json({ error: 'Verify payment and disputes first.' }, { status: 409 });
  const { data: threads, error: threadError } = await admin
    .from('guild_threads')
    .select('id')
    .eq('tenant_slug', tenant.slug)
    .eq('thread_type', 'dispute')
    .eq('order_id', orderId)
    .limit(50);
  if (threadError || !threads || threads.length >= 50)
    return NextResponse.json({ error: 'Verify disputes first.' }, { status: 409 });
  if (threads.length) {
    const reports = await admin
      .from('guild_message_reports')
      .select('id')
      .in(
        'thread_id',
        threads.map((t) => t.id),
      )
      .eq('reason', 'marketplace_dispute')
      .in('status', ['open', 'reviewing'])
      .limit(1);
    if (reports.error || reports.data?.length)
      return NextResponse.json({ error: 'Resolve the dispute first.' }, { status: 409 });
  }
  if (body.verifyOnly === true) return NextResponse.json({ amountCents: due });
  const { data: recorded, error } = await admin
    .from('market_orders')
    .update({
      seller_paid_at: now,
      seller_payout_cents: due,
      seller_payout_method,
      seller_payout_reference,
      seller_payout_note,
    })
    .eq('id', orderId)
    .eq('tenant_slug', tenant.slug)
    .eq('status', 'completed')
    .is('seller_paid_at', null)
    .eq('stripe_payment_intent_id', order.stripe_payment_intent_id)
    .eq('amount_cents', order.amount_cents)
    .eq('shipping_cents', order.shipping_cents)
    .eq('platform_fee_cents', order.platform_fee_cents)
    .eq('seller_payout_cents', order.seller_payout_cents)
    .eq('payout_recipient_id', order.payout_recipient_id)
    .eq('seller_id', order.seller_id)
    .eq('delivered_at', order.delivered_at)
    .select('id')
    .maybeSingle();
  if (!recorded)
    return NextResponse.json(
      { error: 'Payout unavailable. Verify delivery, disputes and prior payment.' },
      { status: 409 },
    );

  return NextResponse.json({ success: true });
}
