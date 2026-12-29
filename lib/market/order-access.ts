import type { SupabaseClient } from '@supabase/supabase-js';

export async function getMarketOrderForUser(
  supabase: SupabaseClient,
  orderId: string,
  userId: string,
  tenant: string,
) {
  const { data: order, error } = await supabase
    .from('market_orders')
    .select(
      `
      id, order_ref, status, amount_cents, shipping_cents, created_at, updated_at,
      listing_id, buyer_id, seller_id,size_us,
      shipping_address, shipping_carrier, tracking_number,
      shipping_label_storage_path,
      shipped_at, delivered_at,
      platform_fee_cents, seller_payout_cents, seller_paid_at, seller_payout_method,
      market_listings(id, title, brand, model, size, market_listing_images(public_url, clean_public_url, use_clean, display_order))
    `,
    )
    .eq('tenant_slug', tenant)
    .eq('id', orderId)
    .maybeSingle();

  if (error || !order) return null;
  if (order.buyer_id !== userId && order.seller_id !== userId) return null;
  return order;
}

export function orderRole(
  order: { buyer_id: string; seller_id: string },
  userId: string,
): 'buyer' | 'seller' | null {
  if (order.buyer_id === userId) return 'buyer';
  if (order.seller_id === userId) return 'seller';
  return null;
}

export async function linkedTrade(db: SupabaseClient, tenant: string, id: string) {
  const link = await db
    .from('market_offers')
    .select('accepted_trade_id,offer_type,status')
    .eq('tenant_slug', tenant)
    .eq('accepted_order_id', id)
    .maybeSingle();
  if (
    link.data &&
    (link.data.status !== 'accepted' ||
      Boolean(link.data.accepted_trade_id) !== (link.data.offer_type === 'cash_and_trade'))
  ) {
    return { data: null, error: true };
  }
  return link;
}
