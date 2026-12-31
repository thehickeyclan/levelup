import { marketSellerPayout, historicalOrderFee } from '@/lib/market/fees';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { linkedTrade, getMarketOrderForUser, orderRole } from '@/lib/market/order-access';

import {
  formatShippingAddress,
  trackingId,
  normalizeCarrier,
  orderStatusLabel,
  trackingUrl,
  type MarketShippingCarrier,
  type ShippingAddress,
} from '@/lib/market/shipping';
import { createNotification } from '@/lib/notifications';
import { primaryListingImageUrl } from '@/lib/market/listing-images';
import { recordCompletedGuildSale } from '@/lib/market/market-value';

async function privateOrderThread(
  admin: ReturnType<typeof createAdminClient>,
  tenant: string,
  order: { id: string; buyer_id: string; seller_id: string },
) {
  const { data } = await admin
    .from('guild_threads')
    .select('id,participant_ids')
    .eq('tenant_slug', tenant)
    .eq('order_id', order.id)
    .eq('thread_type', 'order')
    .eq('is_public', false)
    .maybeSingle();
  const ids = data?.participant_ids;
  return Array.isArray(ids) &&
    ids.length === 2 &&
    ids.includes(order.buyer_id) &&
    ids.includes(order.seller_id)
    ? data!.id
    : null;
}
function labelPath(
  order: { id: string; seller_id: string; status: string; shipping_label_storage_path: string | null },
  tenant: string,
  user: string,
) {
  const path = order.shipping_label_storage_path;
  const prefix = tenant + '/' + user + '/' + order.id + '/label-';
  return order.seller_id === user &&
    ['paid', 'shipped'].includes(order.status) &&
    path?.startsWith(prefix) &&
    /^\d+\.(jpg|jpeg|png|webp|heic)$/i.test(path.slice(prefix.length))
    ? path
    : null;
}
async function signedLabelUrl(admin: ReturnType<typeof createAdminClient>, storagePath: string | null) {
  if (!storagePath) return null;
  const { data } = await admin.storage.from('market-shipping-labels').createSignedUrl(storagePath, 3600);
  return data?.signedUrl ?? null;
}

function serializeOrder(
  order: Record<string, unknown>,
  role: 'buyer' | 'seller',
  labelSignedUrl: string | null,
  threadId: string | null,
) {
  const listing = order.market_listings as Record<string, unknown> | null;
  const images = (listing?.market_listing_images as Parameters<typeof primaryListingImageUrl>[0]) ?? [];
  const primary = primaryListingImageUrl(images);
  const carrier = (order.shipping_carrier as MarketShippingCarrier) || 'other';
  const tracking = (order.tracking_number as string) || null;
  const addr = (
    role === 'seller' && ['paid', 'shipped'].includes(String(order.status)) ? order.shipping_address : null
  ) as ShippingAddress | null;

  return {
    id: order.id,
    order_ref: order.order_ref,
    status: order.status,
    status_label: orderStatusLabel(order.status as string),
    amount_cents: order.amount_cents,
    shipping_cents: order.shipping_cents,
    created_at: order.created_at,
    shipped_at: order.shipped_at,
    delivered_at: order.delivered_at,
    listing_id: order.listing_id,
    listing_title: listing?.title || [listing?.brand, listing?.model].filter(Boolean).join(' ') || 'Listing',
    listing_image: primary,
    role,
    shipping_carrier: carrier,
    tracking_number: tracking,
    tracking_url: tracking ? trackingUrl(carrier, tracking) : null,
    shipping_address: role === 'seller' ? addr : null,
    shipping_address_formatted: addr ? formatShippingAddress(addr) : null,
    size_us: order.size_us,
    label_image_url: role === 'seller' && addr ? labelSignedUrl : null,
    // Seller-only payout visibility: amount, and whether the Guild has sent it yet.
    payout_cents: role === 'seller' ? marketSellerPayout(order) : null,
    platform_fee: role === 'seller' ? historicalOrderFee(order) : null,
    payout_paid_at: role === 'seller' ? ((order.seller_paid_at as string) ?? null) : null,
    payout_method: role === 'seller' ? ((order.seller_payout_method as string) ?? null) : null,
    payout_status:
      role !== 'seller'
        ? null
        : order.seller_paid_at
          ? 'paid'
          : order.status === 'completed' || order.status === 'delivered'
            ? 'ready'
            : order.status === 'cancelled' || order.status === 'refunded'
              ? 'na'
              : 'pending',
    can_add_tracking: role === 'seller' && order.status === 'paid',
    can_mark_received: role === 'buyer' && order.status === 'shipped',
    can_review: role === 'buyer' && order.status === 'completed',
    can_review_counterparty: order.status === 'completed',
    thread_id: threadId,
    viewer_id: null as string | null,
  };
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase, tenant, user } = ctx;
  const { id } = await params;

  const order = await getMarketOrderForUser(supabase, id, user!.id, tenant.slug);
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  const role = orderRole(order, user!.id)!;
  const admin = createAdminClient(tenant.slug);
  const labelSignedUrl = await signedLabelUrl(admin, labelPath(order, tenant.slug, user!.id));
  const threadId = await privateOrderThread(admin, tenant.slug, order);
  const serialized = serializeOrder(order, role, labelSignedUrl, threadId);
  // An expired offer can retain its cancelled order. It has no writable shipment.
  const link = order.status === 'cancelled' ? null : await linkedTrade(admin, tenant.slug, id);
  if (link?.error) return NextResponse.json({ error: 'Check payment status again.' }, { status: 503 });
  const tradeId = link?.data?.accepted_trade_id;
  let feeTrade = null;
  if (tradeId) {
    const { data } = await supabase
      .from('market_trades')
      .select('initiator_fee_paid,receiver_fee_paid,fulfillment')
      .eq('tenant_slug', tenant.slug)
      .eq('id', tradeId)
      .maybeSingle();
    if (
      serialized.payout_status === 'ready' &&
      (!data?.fulfillment?.initiator?.received || !data?.fulfillment?.receiver?.received)
    )
      serialized.payout_status = 'pending';
    if (!data?.initiator_fee_paid || !data.receiver_fee_paid) feeTrade = tradeId;
  }
  Object.assign(serialized, {
    trade_id: tradeId,
    can_add_tracking: !tradeId && serialized.can_add_tracking,
    can_mark_received: !tradeId && serialized.can_mark_received,
    fee_trade: feeTrade,
    deadline:
      order.status === 'pending_payment'
        ? new Date(
            Date.parse(order.created_at) + (tradeId ? 72 * 3600000 : link?.data ? 86400000 : 35 * 60000),
          ).toISOString()
        : null,
  });
  serialized.viewer_id = user!.id;

  return NextResponse.json({ order: serialized });
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase, tenant, user } = ctx;
  const { id } = await params;
  const admin = createAdminClient(tenant.slug);

  const order = await getMarketOrderForUser(supabase, id, user!.id, tenant.slug);
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  const linked = await linkedTrade(admin, tenant.slug, order.id);
  if (linked.error || linked.data?.accepted_trade_id)
    return NextResponse.json({ error: 'Use the trade to manage both shipments.' }, { status: 409 });

  const threadId = await privateOrderThread(admin, tenant.slug, order);

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    status?: string;
    tracking_number?: string;
    carrier?: string;
  };
  const role = orderRole(order, user!.id);

  if (body.tracking_number && role === 'seller') {
    if (order.status !== 'paid') {
      return NextResponse.json({ error: 'Order is not ready for tracking' }, { status: 400 });
    }
    const tracking = trackingId(body.tracking_number);
    const carrier = normalizeCarrier(typeof body.carrier === 'string' ? body.carrier : null);
    if (!tracking) return NextResponse.json({ error: 'Tracking number required' }, { status: 400 });

    const now = new Date().toISOString();
    const changed = await admin
      .from('market_orders')
      .update({ status: 'shipped', tracking_number: tracking, shipping_carrier: carrier, shipped_at: now })
      .eq('tenant_slug', tenant.slug)
      .eq('id', id)
      .eq('status', order.status)
      .select('id')
      .maybeSingle();
    if (!changed.data)
      return NextResponse.json({ error: 'Order changed. Refresh before continuing.' }, { status: 409 });

    await createNotification(admin, {
      user_id: order.buyer_id as string,
      type: 'market_order_shipped',
      title: 'Tracking added to your order',
      body: `Tracking: ${tracking}`,
      data: { order_id: id, link: `/market/orders/${id}` },
    });

    const updated = {
      ...order,
      status: 'shipped',
      tracking_number: tracking,
      shipping_carrier: carrier,
      shipped_at: now,
    };
    const labelSignedUrl = await signedLabelUrl(admin, labelPath(order, tenant.slug, user!.id));
    const serialized = serializeOrder(updated, 'seller', labelSignedUrl, threadId);
    serialized.viewer_id = user!.id;
    return NextResponse.json({ order: serialized });
  }

  if ((body.action === 'received' || body.status === 'completed') && role === 'buyer') {
    if (order.status !== 'shipped') {
      return NextResponse.json({ error: 'Order is not shipped yet' }, { status: 400 });
    }

    const now = new Date().toISOString();
    const changed = await admin
      .from('market_orders')
      .update({ status: 'completed', delivered_at: now })
      .eq('tenant_slug', tenant.slug)
      .eq('id', id)
      .eq('status', order.status)
      .select('id')
      .maybeSingle();
    if (!changed.data)
      return NextResponse.json({ error: 'Order changed. Refresh before continuing.' }, { status: 409 });

    await createNotification(admin, {
      user_id: order.seller_id as string,
      type: 'market_order_delivered',
      title: 'Buyer received your shipment',
      body: 'The buyer confirmed delivery. Check Orders for payout status.',
      data: { order_id: id },
    });

    void recordCompletedGuildSale(admin, id).catch((err) => {
      console.error('recordCompletedGuildSale:', err);
    });

    const labelSignedUrl = await signedLabelUrl(admin, labelPath(order, tenant.slug, user!.id));
    const updated = { ...order, status: 'completed', delivered_at: now };
    const serialized = serializeOrder(updated, 'buyer', labelSignedUrl, threadId);
    serialized.viewer_id = user!.id;
    return NextResponse.json({ order: serialized });
  }

  return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
}
