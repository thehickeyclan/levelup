import { quoteRequired } from '@/apps/mobile/lib/separate-shipping';
import { POST as respond } from './respond/route';
import { dollars } from '@/apps/mobile/lib/market-stories';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { requireMarketUser } from '@/lib/market/auth';
import { createNotification } from '@/lib/notifications';

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const action = (
    await req
      .clone()
      .json()
      .catch(() => null)
  )?.action;
  if (action === 'accept' || action === 'decline') return respond(req, { params });
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { tenant, user } = ctx;
  const admin = createAdminClient(tenant.slug);
  const { id } = await params;

  if (action !== 'withdraw') return NextResponse.json({ error: 'Unknown action' }, { status: 400 });

  const { data: offer, error: offerErr } = await admin
    .from('market_offers')
    .select(
      'id, buyer_id, listing_id, status, offer_type, amount_cents, message, expires_at, market_listings!listing_id!inner(tenant_slug, seller_id, title, brand, model)'
    )
    .eq('tenant_slug', tenant.slug)
    .eq('market_listings.tenant_slug', tenant.slug)
    .eq('id', id)
    .maybeSingle();

  if (offerErr) {
    console.error('offer patch lookup:', offerErr);
    return NextResponse.json({ error: 'Could not load offer' }, { status: 500 });
  }
  if (!offer) return NextResponse.json({ error: 'Offer not found' }, { status: 404 });

  const listingRaw = offer.market_listings;
  const listing = (Array.isArray(listingRaw) ? listingRaw[0] : listingRaw) as {
    seller_id: string;
    title: string;
    brand: string;
    model: string;
  } | null;

  if (!listing) {
    return NextResponse.json({ error: 'Offer not found' }, { status: 404 });
  }
  if (offer.buyer_id !== user!.id) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  if (offer.status!=='pending' && !quoteRequired(offer.status,offer.message)) return NextResponse.json({error:'Offer already handled'},{status:409});
  const listingLabel = [listing.brand, listing.model].filter(Boolean).join(' ') || listing.title;
  const withdraw = (status: string) =>
    admin
      .from('market_offers')
      .update({ status })
      .eq('tenant_slug', tenant.slug)
      .eq('buyer_id', user!.id)
      .eq('id', id)
      .eq('status', offer.status)
      .select('id')
      .maybeSingle();
  const result = await withdraw('withdrawn');
  // The original offers check constraint only accepts expired as a buyer-closed state.
  const { data: updated, error } = result.error?.code === '23514' ? await withdraw('expired') : result;
  if (error) return NextResponse.json({ error: 'Could not withdraw this offer.' }, { status: 500 });
  if (!updated) return NextResponse.json({ error: 'Offer already handled' }, { status: 409 });
  const cash = dollars(Number(offer.amount_cents ?? 0));
  const description =
    offer.offer_type === 'trade' ? 'trade' : offer.offer_type === 'cash_and_trade' ? 'trade + ' + cash : cash;
  await createNotification(admin, {
    user_id: listing.seller_id,
    type: 'market_offer_withdrawn',
    title: 'Offer withdrawn',
    body: `The buyer withdrew the ${description} offer on ${listingLabel}.`,
    data: { offer_id: id, listing_id: offer.listing_id },
  }).catch((e) => console.warn('offer withdraw notification:', e));
  return NextResponse.json({ ok: true, status: 'withdrawn' });
}
