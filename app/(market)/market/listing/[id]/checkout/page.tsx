import { needsNewShippingQuote, separateShippingNotice, shippingQuoteUnavailable } from '@/apps/mobile/lib/separate-shipping';
import Link from 'next/link';
import { orderDeadline, payable } from '@/apps/mobile/lib/market-order-presentation';
import { checkoutReturn } from '@/lib/market/checkout-state';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getTenantByDomain } from '@/config/tenants';
import { getSellerProfile } from '@/lib/market/seller';
import { primaryListingImageUrl } from '@/lib/market/listing-images';
import { fetchListingSizes, parseListingSizeUs } from '@/lib/market/listing-sizes';
import { ListingCheckoutClient } from './checkout-form-client';

export default async function ListingCheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ order?: string; size?: string }>;
}) {
  const { id: listingId } = await params;
  const sp = await searchParams;
  const orderId = sp.order?.trim() || null;
  const sizeParam = sp.size?.trim() || null;

  const headersList = await headers();
  const host = headersList.get('host') || '';
  const tenant = getTenantByDomain(host);
  if (!tenant) redirect('/404');

  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login?redirect=' + encodeURIComponent(checkoutReturn(listingId, orderId, sizeParam)));

  const { data: listing } = await supabase
    .from('market_listings')
    .select(
      `
      id, title, brand, model, size, condition, wear_state, status, seller_id, listing_type, price_cents, shipping_cents,
      locked_buyer_id,
      market_listing_images(public_url, clean_public_url, use_clean, display_order)
    `
    )
    .eq('tenant_slug', tenant.slug)
    .eq('id', listingId)
    .maybeSingle();

  if (!orderId && (!listing || listing.status !== 'active' || listing.listing_type !== 'sell')) {
    redirect(`/market/listing/${listingId}`);
  }

  let amountCents = (listing?.price_cents as number | null) ?? null;
  let shippingCents = (listing?.shipping_cents as number) ?? 0;
  let resolvedOrderId: string | null = null;
  let deadline: string | null = null;
  let orderSizeUs: number | null = null;

  if (orderId) {
    const { data: order } = await supabase
      .from('market_orders')
      .select('id, buyer_id, listing_id, amount_cents, shipping_cents, status, size_us, created_at')
      .eq('tenant_slug', tenant.slug)
      .eq('id', orderId)
      .maybeSingle();

    if (
      !order ||
      order.buyer_id !== user.id ||
      order.listing_id !== listingId
    ) {
      redirect(`/market/listing/${listingId}`);
    }
    if (order.status !== 'pending_payment' || !listing || listing.status !== 'active') redirect('/market/orders/' + orderId);
    const link = await supabase
      .from('market_offers')
      .select('accepted_trade_id')
      .eq('tenant_slug', tenant.slug)
      .eq('accepted_order_id', orderId)
      .maybeSingle();
    if (link.error) redirect('/market/orders/' + orderId);
    deadline = orderDeadline(order.created_at, link.data?.accepted_trade_id ? 'trade' : link.data ? 'cash' : 'direct');
    if (!payable(deadline, Date.now())) redirect('/market/orders/' + orderId);
    if (link.data?.accepted_trade_id) {
      const trade = await supabase
        .from('market_trades')
        .select('initiator_fee_paid,receiver_fee_paid')
        .eq('tenant_slug', tenant.slug)
        .eq('id', link.data.accepted_trade_id)
        .maybeSingle();
      if (!trade.data?.initiator_fee_paid || !trade.data.receiver_fee_paid)
        redirect('/market/trade/' + link.data.accepted_trade_id);
    }
    amountCents = order.amount_cents as number;
    shippingCents = (order.shipping_cents as number) ?? 0;
    resolvedOrderId = order.id as string;
    if (order.size_us != null) orderSizeUs = Number(order.size_us);
  } else {
    if (!listing) redirect('/market/listing/' + listingId);
    if (listing.locked_buyer_id === user.id) redirect('/market/orders');
    if (listing.seller_id === user.id) redirect(`/market/listing/${listingId}`);
    if (needsNewShippingQuote(tenant.slug, false)) return <main className="mx-auto max-w-md space-y-4 p-5"><h1 className="text-2xl font-bold">{listing.title}</h1><p className="text-xl font-bold">{((listing.price_cents ?? 0)/100).toLocaleString('en-US',{style:'currency',currency:'USD'})}</p><p>{separateShippingNotice}</p><p role="status">{shippingQuoteUnavailable}</p><Link className="block font-semibold text-accent" href={`/market/listing/${listingId}`}>Back to listing</Link><Link className="block underline" href="/market/orders">Existing orders</Link></main>;

    if (!amountCents || amountCents <= 0) redirect(`/market/listing/${listingId}`);
    if (listing.locked_buyer_id && listing.locked_buyer_id !== user.id) {
      redirect(`/market/listing/${listingId}`);
    }
  }

  if (!listing) redirect('/market/listing/' + listingId);
  const seller = await getSellerProfile(tenant.slug, listing.seller_id as string);

  const inventorySizes = await fetchListingSizes(supabase, listingId);
  const selectedSizeUs = orderId
    ? orderSizeUs
    : inventorySizes.length > 0
      ? parseListingSizeUs(sizeParam)
      : null;

  if (inventorySizes.length > 0 && !orderId && selectedSizeUs == null) {
    redirect(`/market/listing/${listingId}`);
  }

  if (
    inventorySizes.length > 0 &&
    !orderId &&
    selectedSizeUs != null &&
    !inventorySizes.some((row) => row.size_us === selectedSizeUs && row.quantity > 0)
  ) {
    redirect(`/market/listing/${listingId}`);
  }

  const displaySize = orderId
    ? (orderSizeUs ?? Number(listing.size))
    : selectedSizeUs != null
      ? selectedSizeUs
      : Number(listing.size);

  return (
    <ListingCheckoutClient
      summary={{
        listingId,
        orderId: resolvedOrderId,
        title: listing.title as string,
        brand: listing.brand as string,
        model: listing.model as string,
        size: displaySize,
        selectedSizeUs: inventorySizes.length > 0 ? selectedSizeUs : orderSizeUs,
        condition: listing.condition as string,
        wearState: listing.wear_state as string | null,
        sellerName: seller?.displayName ?? 'Guild member',
        imageUrl: primaryListingImageUrl(
          listing.market_listing_images as { public_url: string; display_order: number }[] | null
        ),
        amountCents: amountCents!,
        shippingCents,
        deadline,
      }}
    />
  );
}
