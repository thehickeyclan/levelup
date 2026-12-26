import { redirect } from 'next/navigation';
import { checkoutReturn } from '@/lib/market/checkout-state';
export default async function MarketCheckout({
  searchParams,
}: {
  searchParams: Promise<{ listingId?: string; order?: string; size?: string }>;
}) {
  const q = await searchParams;
  if (!q.listingId || !/^[a-z0-9-]+$/i.test(q.listingId)) redirect('/market');
  redirect(checkoutReturn(q.listingId, q.order, q.size));
}
