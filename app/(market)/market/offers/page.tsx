import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantFromRequestHeaders } from '@/config/tenants';
import { fetchInbox } from '@/lib/market/seller-offers-data';
import { OffersInboxClient } from './offers-inbox-client';
import './offers.css';

export const metadata = { title: 'Offers | Guild Market', robots: { index: false, follow: false } };

export default async function MarketOffersPage({
  searchParams,
}: {
  searchParams: Promise<{ listing?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const filter = typeof sp.listing === 'string' ? sp.listing.trim() || undefined : undefined;
  const tenant = getTenantFromRequestHeaders(await headers());
  if (!tenant) return null;
  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const db = createAdminClient(tenant.slug);
  const data = await Promise.all([
    fetchInbox(db, tenant.slug, user.id, 'received', filter, supabase),
    fetchInbox(db, tenant.slug, user.id, 'sent', undefined, supabase),
  ]).catch(() => null);
  return (
    <OffersInboxClient
      key={filter ?? 'all'}
      offers={data?.flat() ?? []}
      failed={!data}
      initialTime={Date.now()}
      currentUserId={user.id}
      filtered={!!filter}
      initialTab={sp.tab === 'sent' || sp.tab === 'history' || sp.tab === 'received' ? sp.tab : undefined}
    />
  );
}
