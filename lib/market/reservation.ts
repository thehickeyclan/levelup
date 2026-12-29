import type { SupabaseClient } from '@supabase/supabase-js';
import type Stripe from 'stripe';
import { calcMarketFees } from './fees';
import { resolvePayoutRecipientId } from './seller';
import { reserveListingSize, restoreListingSize } from './listing-sizes';

export const orderFields =
  'id, tenant_slug, listing_id, seller_id, buyer_id, amount_cents, shipping_cents, platform_fee_cents, seller_payout_cents, order_ref,payout_recipient_id, status, size_us, stripe_checkout_session_id, created_at';
export type HeldOrder = {
  id: string;
  tenant_slug: string;
  listing_id: string;
  seller_id: string;
  buyer_id: string;
  amount_cents: number;
  shipping_cents: number;
  platform_fee_cents: number;
  seller_payout_cents: number;
  order_ref: string;
  payout_recipient_id: string;
  status: string;
  size_us: number | null;
  stripe_checkout_session_id: string | null;
  created_at: string;
};
export async function inventory(db: SupabaseClient, id: string) {
  const { data, error } = await db
    .from('market_listing_sizes')
    .select('size_us,quantity')
    .eq('listing_id', id)
    .order('id')
    .limit(100);
  if (error) throw new Error('Unable to verify inventory');
  return (data ?? []).map((row) => ({ size: Number(row.size_us), qty: Number(row.quantity) }));
}
export async function release(db: SupabaseClient, tenant: string, id: string, buyer: string, stamp?: string) {
  let q = db
    .from('market_listings')
    .update({ locked_at: null, locked_buyer_id: null })
    .eq('tenant_slug', tenant)
    .eq('id', id)
    .eq('status', 'active')
    .eq('locked_buyer_id', buyer);
  if (stamp) q = q.eq('locked_at', stamp);
  const { error } = await q;
  if (error) throw new Error('Could not release reservation');
}
export async function reserveOrder(
  db: SupabaseClient,
  tenant: string,
  id: string,
  buyer: string,
  requested: number | null,
  offer?: { amount: number; seller: string; trade: boolean }
) {
  // Serialize on the parent even for size runs. Never infer a single pair from a failed read.
  const stamp = new Date().toISOString();
  const { data: pair, error } = await db
    .from('market_listings')
    .update({ locked_buyer_id: buyer, locked_at: stamp })
    .eq('tenant_slug', tenant)
    .eq('id', id)
    .eq('status', 'active')
    .is('locked_buyer_id', null)
    .select(
      'id,price_cents,shipping_cents,seller_id,condition,title,listing_type,size,accepts_offers,open_to_trade'
    )
    .maybeSingle();
  if (!pair || error) return null;
  let reserved: number | null = null,
    keep = false;
  try {
    if (
      pair.seller_id === buyer ||
      (offer
        ? pair.seller_id !== offer.seller ||
          pair.accepts_offers === false ||
          pair.listing_type === 'trade' ||
          (offer.trade && !pair.open_to_trade)
        : pair.listing_type !== 'sell')
    )
      return null;
    const amount = offer?.amount ?? Number(pair.price_cents);
    if (!Number.isSafeInteger(amount) || amount < 100 || !Number.isSafeInteger(pair.shipping_cents ?? 0) || pair.shipping_cents < 0) return null;
    const recipient = await resolvePayoutRecipientId(db, pair.seller_id);
    if (!recipient) return null;
    const sizes = await inventory(db, id);
    if (sizes.length) {
      const available = sizes.filter((s) => s.qty > 0);
      const size = requested ?? (offer && sizes.length === 1 ? sizes[0].size : null);
      if (
        !size ||
        !available.some((s) => s.size === size) ||
        (offer?.trade && available.reduce((n, s) => n + s.qty, 0) !== 1)
      )
        return null;
      if (!(await reserveListingSize(db, id, size)).ok) return null;
      reserved = size;
    } else if (requested != null && requested !== Number(pair.size)) return null;
    const { feeCents, payoutCents } = calcMarketFees(amount);
    const { data: ai } = await db
      .from('market_ai_analysis')
      .select('condition_grade_suggested,condition_score')
      .eq('listing_id', id)
      .maybeSingle();
    const { data, error: insertError } = await db
      .from('market_orders')
      .insert({
        tenant_slug: tenant,
        listing_id: id,
        buyer_id: buyer,
        seller_id: pair.seller_id,
        payout_recipient_id: recipient,
        amount_cents: amount,
        shipping_cents: pair.shipping_cents ?? 0,
        platform_fee_cents: feeCents,
        seller_payout_cents: payoutCents + (pair.shipping_cents ?? 0),
        created_at: stamp,
        status: 'pending_payment',
        seller_condition: pair.condition,
        size_us: reserved,
        shipping_address: null,
        ai_condition_grade: ai?.condition_grade_suggested ?? null,
        ai_condition_score: ai?.condition_score ?? null,
      })
      .select(orderFields)
      .single();
    if (insertError || !data) return null;
    keep = true;
    return data as HeldOrder;
  } finally {
    if (!keep) {
      if (reserved) await restoreListingSize(db, id, reserved);
      await release(db, tenant, id, buyer, stamp);
    }
  }
}

export async function cancelPending(db: SupabaseClient, order: HeldOrder, stripe?: Stripe) {
  const current = await db
    .from('market_listings')
    .select('id')
    .eq('tenant_slug', order.tenant_slug)
    .eq('id', order.listing_id)
    .eq('seller_id', order.seller_id)
    .eq('locked_buyer_id', order.buyer_id)
    .eq('locked_at', order.created_at)
    .eq('status', 'active')
    .maybeSingle();
  if (current.error) return false;
  if (!current.data) {
    if (order.stripe_checkout_session_id && !stripe) return false;
    const old = order.stripe_checkout_session_id
      ? await stripe!.checkout.sessions.retrieve(order.stripe_checkout_session_id)
      : null;
    if (!(await adoptLegacyHold(db, order, old))) return false;
  }
  const sessionId = order.stripe_checkout_session_id;
  if (sessionId) {
    if (!stripe) return false;
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.metadata?.market_order_id !== order.id) return false;
    if (session.status === 'open') await stripe.checkout.sessions.expire(session.id);
    else if (session.status !== 'expired') return false;
  }
  let q = db
    .from('market_orders')
    .update({ status: 'cancelled', shipping_address: null })
    .eq('id', order.id)
    .eq('tenant_slug', order.tenant_slug)
    .eq('status', 'pending_payment');
  q = sessionId ? q.eq('stripe_checkout_session_id', sessionId) : q.is('stripe_checkout_session_id', null);
  const { data, error } = await q.select('id').maybeSingle();
  if (error) throw new Error('Unable to cancel order');
  if (!data) return false;
  if (order.size_us != null) await restoreListingSize(db, order.listing_id, Number(order.size_us));
  await db
    .from('market_offers')
    .update({ status: 'expired' })
    .eq('tenant_slug', order.tenant_slug)
    .eq('accepted_order_id', order.id)
    .eq('status', 'accepted');
  await release(db, order.tenant_slug, order.listing_id, order.buyer_id, order.created_at);
  return true;
}

// Before v2, direct sales locked a few moments before order creation, and
// size runs only decremented quantity. Adopt that hold once, never decrement twice.
export function legacySessionFor(order: HeldOrder, session: Stripe.Checkout.Session) {
  const m = session.metadata;
  return (
    session.id === order.stripe_checkout_session_id &&
    session.mode === 'payment' &&
    session.currency === 'usd' &&
    session.amount_total === order.amount_cents + order.shipping_cents &&
    m?.app === 'guild-market' &&
    m.market_checkout === 'true' &&
    !m.reservation &&
    m.tenant_slug === order.tenant_slug &&
    m.market_order_id === order.id &&
    m.listing_id === order.listing_id &&
    m.buyer_id === order.buyer_id &&
    m.seller_id === order.seller_id
  );
}

export async function adoptLegacyHold(
  db: SupabaseClient,
  order: HeldOrder,
  session: Stripe.Checkout.Session | null
) {
  if (order.status !== 'pending_payment' || order.seller_id === order.buyer_id) return false;
  if (session ? !legacySessionFor(order, session) : !!order.stripe_checkout_session_id) return false;
  const { data: pair } = await db
    .from('market_listings')
    .select('locked_buyer_id,locked_at')
    .eq('tenant_slug', order.tenant_slug)
    .eq('id', order.listing_id)
    .eq('seller_id', order.seller_id)
    .eq('status', 'active')
    .maybeSingle();
  if (!pair) return false;
  const sizes = await inventory(db, order.listing_id);
  if (order.size_us != null) {
    if (!session || !sizes.some((r) => r.size === Number(order.size_us))) return false;
  } else if (sizes.length) return false;
  const q = db
    .from('market_listings')
    .update({ locked_buyer_id: order.buyer_id, locked_at: order.created_at })
    .eq('tenant_slug', order.tenant_slug)
    .eq('id', order.listing_id)
    .eq('seller_id', order.seller_id)
    .eq('status', 'active');
  if (pair.locked_buyer_id) {
    const lag = Date.parse(order.created_at) - Date.parse(pair.locked_at);
    if (
      !session ||
      pair.locked_buyer_id !== order.buyer_id ||
      !Number.isFinite(lag) ||
      lag <= 0 ||
      lag > 120000
    )
      return false;
    q.eq('locked_buyer_id', order.buyer_id).eq('locked_at', pair.locked_at);
  } else {
    if (order.size_us == null) {
      // A legacy accepted cash offer did not create a lock or a session.
      const offer = await db
        .from('market_offers')
        .select('id')
        .eq('tenant_slug', order.tenant_slug)
        .eq('listing_id', order.listing_id)
        .eq('buyer_id', order.buyer_id)
        .eq('status', 'accepted')
        .eq('offer_type', 'cash')
        .eq('amount_cents', order.amount_cents)
        .eq('accepted_order_id', order.id)
        .maybeSingle();
      if (!offer.data) return false;
    }
    q.is('locked_buyer_id', null).is('locked_at', null);
  }
  const { data } = await q.select('id').maybeSingle();
  if (!data) return false;
  const live = await db
    .from('market_orders')
    .select('id')
    .eq('id', order.id)
    .eq('tenant_slug', order.tenant_slug)
    .eq('status', 'pending_payment')
    .maybeSingle();
  if (!live.data && !live.error)
    await release(db, order.tenant_slug, order.listing_id, order.buyer_id, order.created_at);
  return !!live.data;
}
