import { handleDb } from '@/lib/market/storefront-handles';
import { brandChoices } from '@/apps/mobile/lib/market-brand-filter';
import { BROWSE_BRANDS } from '@/lib/market/brands';
import { pendingOfferCount } from '@/lib/market/seller-offers-data';
import { activeGiveaway } from '@/lib/market/giveaway';
import { Suspense } from 'react';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantByDomain } from '@/config/tenants';
import { fetchMarketBrowseListings } from '@/lib/market/browse-listings';
import { fetchMarketCollectorBrowseData } from '@/lib/market/collector-browse';
import { fetchMarketBrandCatalog } from '@/lib/market/market-brand-catalog';
import { MarketBrowseClient } from './market-browse-client';
import Link from 'next/link';
import { catalog as publicCatalog } from '@/lib/market/public-catalog';
import { marketMetadata } from '@/lib/market/share-metadata';

export const metadata = marketMetadata;

function parsePriceParam(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const n = Number(value);
  return Number.isFinite(n) ? n : undefined;
}

export default async function MarketPage({
  searchParams,
}: {
  searchParams: Promise<{ minPrice?: string; maxPrice?: string; brand?: string }>;
}) {
  const headersList = await headers();
  const host = headersList.get('host') || '';
  const tenant = getTenantByDomain(host);
  const sp = await searchParams;
  const brand = typeof sp.brand === 'string' ? sp.brand.trim() : '';
  const minPrice = parsePriceParam(sp.minPrice);
  const maxPrice = parsePriceParam(sp.maxPrice);
  const browseFilters = minPrice != null || maxPrice != null ? { minPrice, maxPrice } : undefined;

  let signedIn = false;
  let listings: Awaited<ReturnType<typeof fetchMarketBrowseListings>> = [];
  let collectionListings: Awaited<ReturnType<typeof fetchMarketBrowseListings>> = [];
  let collectors: Awaited<ReturnType<typeof fetchMarketCollectorBrowseData>>['collectors'] = [];
  let browseBrands: string[] = [...BROWSE_BRANDS];
  let pendingOffers = 0;
  let browsePairCount = 0;
  let myCollectionCount = 0;

  if (tenant) {
    const supabase = await createClient(tenant.slug);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    signedIn = Boolean(user);
    // Browsing is public, but RLS hides listings from the anon client — read
    // the shared browse data through the admin client for logged-out visitors.
    const db = user ? supabase : createAdminClient(tenant.slug);

    const handles = handleDb(tenant.slug);
    const [fetchedListings, browseCountResult] = await Promise.all([
      fetchMarketBrowseListings(db, tenant.slug, {
        handles,
        allTypes: true,
        limit: 150,
        ...browseFilters,
      }),
      db
        .from('market_listings')
        .select('id', { count: 'exact', head: true })
        .eq('tenant_slug', tenant.slug)
        .eq('status', 'active'),
    ]);
    listings = fetchedListings;
    browsePairCount = browseCountResult.count ?? 0;

    // Keep brand discovery independent of the collector panel and selected filters.
    const [collectorData, catalog, brandFeed] = await Promise.all([
      fetchMarketCollectorBrowseData(db, tenant.slug, handles).catch(() => null),
      fetchMarketBrandCatalog(db, tenant.slug),
      brand && brand !== 'all' && brand.length <= 40 && fetchedListings.length === 150
        ? fetchMarketBrowseListings(db, tenant.slug, { handles, allTypes: true, brand, limit: 150 })
        : null,
    ]);
    collectors = collectorData?.collectors ?? [];
    collectionListings = collectorData?.listings ?? [];
    if (brandFeed) listings = brandFeed;
    browseBrands = brandChoices(catalog.browseBrands, [
      ...fetchedListings,
      ...collectionListings,
      ...(brandFeed ?? []),
    ]);

    if (user) {
      try {
        const [offers, collectionCountResult] = await Promise.all([
          pendingOfferCount(supabase, tenant.slug, user.id),
          supabase
            .from('market_listings')
            .select('id', { count: 'exact', head: true })
            .eq('seller_id', user.id)
            .eq('status', 'active'),
        ]);
        pendingOffers = offers;
        myCollectionCount = collectionCountResult.count ?? 0;
      } catch {
        pendingOffers = 0;
        myCollectionCount = 0;
      }
    }
  }

  return (
    <>
      <Suspense
        fallback={
          <div className="min-h-screen pb-24 px-4 pt-6 max-w-4xl mx-auto text-muted-foreground">
            Loading…
          </div>
        }
      >
        <MarketBrowseClient
          giveawayOpen={Boolean(activeGiveaway())}
          signedIn={signedIn}
          initialListings={listings}
          collectionListings={collectionListings}
          collectors={collectors}
          browseBrands={browseBrands}
          pendingOffers={pendingOffers}
          browsePairCount={browsePairCount}
          myCollectionCount={myCollectionCount}
        />
      </Suspense>
      <Suspense fallback={null}>
        {Object.keys(sp).length === 0 && <ShoeLinks />}
      </Suspense>
    </>
  );
}

async function ShoeLinks() {
  const { groups } = await publicCatalog().catch(() => ({ groups: [] }));
  if (!groups.length) return null;
  return (
    <nav aria-label="Browse wrestling shoes by brand and model" className="mx-auto max-w-6xl px-4 pb-24">
      <h2 className="font-semibold">Wrestling shoes by brand and model</h2>
      <div className="mt-2 flex flex-wrap gap-x-5">
        {groups.map((group) => (
          <Link key={group.slug} prefetch={false} className="py-3 text-accent-light" href={group.path}>
            {group.name}
          </Link>
        ))}
      </div>
    </nav>
  );
}
