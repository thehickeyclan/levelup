'use client';

import { useAuth } from '@/lib/auth/use-auth';
import { rememberBrowse, useBrowseRestore } from '@/lib/market/browse-return';
import { searchSize, sizeSuffix } from '@/apps/mobile/lib/market-intent';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useStock } from '@/apps/mobile/lib/use-stock';
import { Camera, Heart, Plus, Search, ShieldCheck, X } from 'lucide-react';
import {
  StoryRail,
  ShoeStory,
  MarketHelp,
  PostSheet,
  type MarketReel,
} from '@/components/market/market-stories';
import { storyReels, isCollection, canTrade, takesOffers, photos, isRare } from '@/apps/mobile/lib/market-stories';
import { marketOrder, buyNow, matchesText } from '@/lib/market/discovery';
import { Button } from '@/components/ui/button';
import { MarketSubNav } from '@/components/market/market-sub-nav';
import { MarketListingCard } from '@/components/market/listing-card';
import { CollectorCard } from '@/components/market/collector-card';
import { matchesBrand } from '@/apps/mobile/lib/market-brand-filter';
import { MarketFilters } from '@/components/market/market-filters';
import { matchesBrowseConditionFilter, type BrowseConditionFilter } from '@/lib/market/wear-state';
import { matchesBrowseColorFilter } from '@/lib/market/color-family';
import type { MarketBrowseListing } from '@/lib/market/browse-listings';
import { filterCollectorsForListings, type MarketCollectorBrowse } from '@/lib/market/collector-browse';

type TypeFilter = 'all' | 'buy' | 'offer' | 'trade' | 'collectors' | 'collection' | 'rare';

function sortListingsByNewest(listings: MarketBrowseListing[]): MarketBrowseListing[] {
  return [...listings].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export function MarketBrowseClient({
  signedIn,
  giveawayOpen = false,
  initialListings,
  collectionListings = [],
  collectors = [],
  browseBrands = [],
  pendingOffers = 0,
  browsePairCount = 0,
  myCollectionCount = 0,
}: {
  signedIn: boolean;
  giveawayOpen?: boolean;
  initialListings: MarketBrowseListing[];
  collectionListings?: MarketBrowseListing[];
  collectors?: MarketCollectorBrowse[];
  browseBrands?: string[];
  pendingOffers?: number;
  browsePairCount?: number;
  myCollectionCount?: number;
}) {
  const router = useRouter();
  const { userRole, effectiveRole } = useAuth();
  const staff = userRole === 'admin' || effectiveRole === 'coach';
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get('q') || '';
  const [query, setQuery] = useState(initialQuery);
  const size = searchParams.get('size') || '';
  const preferredSize = searchSize(query, size);
  function updateQuery(value: string) {
    setQuery(value);
    // Back from a listing should restore the search without a server request per keystroke.
    const url = new URL(window.location.href);
    if (value) url.searchParams.set('q', value);
    else url.searchParams.delete('q');
    window.history.replaceState(null, '', url);
  }
  useEffect(() => setQuery(initialQuery), [initialQuery]);

  const [reel, setReel] = useState<MarketReel | null>(null);
  const [sheet, setSheet] = useState<'post' | 'help' | null>(null);
  const [savedOnly, setSavedOnly] = useState(false);
  const [notice, setNotice] = useState('');
  const pending = useRef(new Set<string>());
  const [heartedIds, setHeartedIds] = useState<Set<string> | null>(null);
  // A seller can publish in another tab or return to a cached storefront.
  const lastFeed = useRef(0);
  useEffect(() => {
    lastFeed.current = Date.now();
  }, [initialListings]);
  const refreshBrands = useCallback(() => {
    // Refresh a stale tab on demand without polling the marketplace.
    if (Date.now() - lastFeed.current < 30000) return;
    lastFeed.current = Date.now();
    router.refresh();
  }, [router]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshBrands();
    };
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) router.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('pageshow', onRestore);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('pageshow', onRestore);
    };
  }, [router, refreshBrands]);

  // Load saved pairs once for signed-in shoppers.
  const heartsLoaded = useRef(false);
  useEffect(() => {
    if (!signedIn || heartsLoaded.current) return;
    heartsLoaded.current = true;
    void (async () => {
      try {
        const res = await fetch('/api/market/my');
        if (!res.ok) throw Error();
        const data = (await res.json()) as { watching?: { id: string }[] };
        setHeartedIds(new Set((data.watching ?? []).map((w) => w.id)));
      } catch {
        setNotice('Could not load saved pairs. Refresh to try again.');
      }
    })();
  }, [signedIn]);

  const toggleHeart = useCallback(
    (listingId: string) => {
      if (!signedIn) {
        router.push('/market-signup?redirect=' + encodeURIComponent('/market/listing/' + listingId + sizeSuffix(preferredSize)));
        return;
      }
      if (!heartedIds || pending.current.has(listingId)) return;
      const hearted = heartedIds.has(listingId);
      pending.current.add(listingId);
      setNotice('');
      const apply = (save: boolean) =>
        setHeartedIds((prev) => {
          const next = new Set(prev ?? []);
          if (save) next.add(listingId);
          else next.delete(listingId);
          return next;
        });
      apply(!hearted);
      void fetch('/api/market/listings/' + listingId + '/follow', { method: hearted ? 'DELETE' : 'POST' })
        .then((res) => {
          if (!res.ok) throw Error();
          window.dispatchEvent(new Event('guild-market-counts-changed'));
        })
        .catch(() => {
          apply(hearted);
          setNotice('Could not update saved pairs. Try again.');
        })
        .finally(() => pending.current.delete(listingId));
    },
    [heartedIds, router, signedIn, preferredSize],
  );

  const rawType = searchParams.get('type') || 'all';
  const type = (
    rawType === 'vault'
      ? 'collectors'
      : rawType === 'sell'
        ? 'buy'
        : ['all', 'buy', 'trade', 'offer', 'collectors', 'collection', 'rare'].includes(rawType)
          ? rawType
          : 'all'
  ) as TypeFilter;
  const brand = searchParams.get('brand') || 'all';
  const color = searchParams.get('color') || 'all';
  const rawCondition = searchParams.get('condition') || 'all';
  const conditionMatch: BrowseConditionFilter | 'new' =
    rawCondition === 'bnib' ||
    rawCondition === 'new_no_box' ||
    rawCondition === 'like_new' ||
    rawCondition === 'good' ||
    rawCondition === 'fair' ||
    rawCondition === 'new'
      ? rawCondition
      : 'all';
  const condition: BrowseConditionFilter = conditionMatch === 'new' ? 'all' : conditionMatch;
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const isCollectors = type === 'collectors';
  const hasActiveFilters =
    savedOnly ||
    Boolean(query.trim()) ||
    brand !== 'all' ||
    color !== 'all' ||
    Boolean(size) ||
    conditionMatch !== 'all' ||
    Boolean(minPrice || maxPrice);

  const setParam = useCallback(
    (key: string, value: string) => {
      const params = new URLSearchParams(searchParams.toString());
      if (!value || value === 'all') params.delete(key);
      else params.set(key, value);
      // Collection pairs have no price — drop stale price filters when switching tabs.
      if (key === 'type' && (value === 'collectors' || value === 'collection')) {
        params.delete('minPrice');
        params.delete('maxPrice');
      }
      const qs = params.toString();
      router.replace(qs ? `/market?${qs}` : '/market', { scroll: false });
    },
    [router, searchParams],
  );

  const setPriceRange = useCallback(
    (min?: number, max?: number) => {
      const params = new URLSearchParams(searchParams.toString());
      if (min != null) params.set('minPrice', String(min));
      else params.delete('minPrice');
      if (max != null) params.set('maxPrice', String(max));
      else params.delete('maxPrice');
      const qs = params.toString();
      router.replace(qs ? `/market?${qs}` : '/market', { scroll: false });
    },
    [router, searchParams],
  );

  const clearAllFilters = useCallback(() => {
    setQuery('');
    setSavedOnly(false);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('brand');
    params.delete('color');
    params.delete('size');
    params.delete('q');
    params.delete('condition');
    params.delete('minPrice');
    params.delete('maxPrice');
    const qs = params.toString();
    router.replace(qs ? `/market?${qs}` : '/market', { scroll: false });
  }, [router, searchParams]);

  const params = new URLSearchParams({
    q: query,
    size,
    brand,
    type,
    condition: conditionMatch,
    minPrice,
    maxPrice,
  });
  const stock = useStock<MarketBrowseListing>(
    !savedOnly && !isCollectors ? params.toString() : '',
    async (path) => {
      const res = await fetch(path);
      if (!res.ok) throw Object.assign(Error(), { status: res.status });
      return res.json();
    },
  );
  useBrowseRestore(stock, signedIn, savedOnly, setSavedOnly, heartedIds !== null);
  const sourceListings = isCollectors ? collectionListings : stock.rows || initialListings;

  const filteredCollectionListings = useMemo(() => {
    if (!isCollectors) return [];

    return collectionListings.filter((l) => {
      if ((savedOnly && !heartedIds?.has(l.id)) || !matchesText(l, query, size)) return false;
      if (!matchesBrand(l.brand, brand)) return false;
      if (color !== 'all' && !matchesBrowseColorFilter(color, l.browse_colors)) return false;
      if (
        conditionMatch !== 'all' &&
        !matchesBrowseConditionFilter(l.condition, l.wear_state, conditionMatch)
      ) {
        return false;
      }
      return true;
    });
  }, [collectionListings, isCollectors, brand, color, size, conditionMatch, query, savedOnly, heartedIds]);

  const displayedCollectors = useMemo(() => {
    if (!isCollectors) return [];
    return filterCollectorsForListings(collectors, collectionListings, filteredCollectionListings);
  }, [isCollectors, collectors, collectionListings, filteredCollectionListings]);

  const collectorsFilterActive =
    isCollectors && filteredCollectionListings.length !== collectionListings.length;

  const filtered = useMemo(() => {
    if (isCollectors) return sortListingsByNewest(filteredCollectionListings);
    const min = minPrice ? Number(minPrice) : undefined;
    const max = maxPrice ? Number(maxPrice) : undefined;

    const result = sourceListings.filter((l) => {
      if ((savedOnly && !heartedIds?.has(l.id)) || (!stock.rows && !matchesText(l, query, size))) return false;
      if (type === 'all' && !savedOnly && !buyNow(l) && !canTrade(l) && !takesOffers(l)) return false;
      if (type === 'collection' && !isCollection(l)) return false;
      if (type === 'buy' && !buyNow(l)) return false;
      if (type === 'offer' && !takesOffers(l)) return false;
      if (type === 'rare' && !isRare(l)) return false;
      // Trade shows formal trade listings plus any pair whose owner is open to trades.
      if (type === 'trade' && !canTrade(l)) return false;
      if (!matchesBrand(l.brand, brand)) return false;
      if (color !== 'all' && !matchesBrowseColorFilter(color, l.browse_colors)) return false;
      if (
        conditionMatch !== 'all' &&
        !matchesBrowseConditionFilter(l.condition, l.wear_state, conditionMatch)
      ) {
        return false;
      }
      if (min != null || max != null) {
        if (l.listing_type === 'collection') return false;
        if (l.price_cents == null) return false;
        if (min != null && l.price_cents < min * 100) return false;
        if (max != null && l.price_cents > max * 100) return false;
      }
      return true;
    });

    const newest = sortListingsByNewest(result);
    return type === 'all' ? newest.sort((a, b) => marketOrder(a) - marketOrder(b)) : newest;
  }, [
    sourceListings,
    stock.rows,
    filteredCollectionListings,
    type,
    brand,
    color,
    size,
    conditionMatch,
    minPrice,
    maxPrice,
    isCollectors,
    query,
    savedOnly,
    heartedIds,
  ]);

  const reels = useMemo(() => storyReels(filtered), [filtered]);
  function openPair(id: string) {
    const sequence = filtered.filter((p) => photos(p).length > 0),
      i = sequence.findIndex((p) => p.id === id);
    if (i >= 0) setReel({ key: 'feed', label: 'Shoe stories', pairs: sequence.slice(i, i + 12) });
  }
  return (
    <div className="gm-store min-h-screen bg-background pb-24" onClickCapture={event => {
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[href]');
      const id = link?.pathname.match(/^\/market\/listing\/([a-f0-9-]{36})$/i)?.[1];
      if (id && link?.origin === window.location.origin) rememberBrowse(id, savedOnly, stock.rows?.length ?? 0);
    }}>
      <div className="mx-auto max-w-6xl px-4">
        <div className="gm-top">
          <div>
            <p className="gm-kicker hidden md:block">Wrestling shoes</p>
            <h1>Guild Market</h1>
          </div>
          <div className="gm-tools">
            <button className="gm-help" aria-label="Safer shopping" onClick={() => setSheet('help')}>
              <ShieldCheck size={21} />
            </button>
            {signedIn && (
              <button
                aria-label="Show saved pairs"
                aria-pressed={savedOnly}
                onClick={() => setSavedOnly(!savedOnly)}
              >
                <Heart size={20} fill={savedOnly ? '#bb2946' : 'none'} />
              </button>
            )}
              <button className={`gm-post ${signedIn ? 'md:!hidden' : ''}`} onClick={() => setSheet('post')}>
                <Plus size={17} /> Sell
              </button>
          </div>
        </div>
        {signedIn && (
          <div><MarketSubNav compactOnMobile={!staff}
            pendingOffers={pendingOffers}
            browseCount={browsePairCount}
            myCollectionCount={myCollectionCount}
          /></div>
        )}
        {notice && <p role="status">{notice}</p>}
        {giveawayOpen && (
          <Link className="gm-promo" href="/market/giveaway" prefetch={false}>
            <span>Wrestling shoe giveaway</span> <strong>See prize →</strong>
          </Link>
        )}
        <div className="hidden md:block"><StoryRail reels={reels} open={setReel} /></div>
        <div className="gm-search">
          <Search size={19} />
          <input
            aria-label="Search wrestling shoes"
            type="search"
            value={query}
            onChange={(e) => updateQuery(e.target.value)}
            placeholder="Search shoes, brands or sizes"
          />
          <Link
            className="flex items-center justify-center min-w-11 min-h-11 text-accent"
            href="/market/collect?mode=scan"
            aria-label="Find by photo"
          >
            <Camera size={22} />
          </Link>
          {query && (
            <button onClick={() => updateQuery('')} aria-label="Clear search">
              <X size={18} />
            </button>
          )}
        </div>
        <MarketFilters
          type={isCollectors ? 'collection' : type}
          brand={brand}
          color={color}
          size={size}
          condition={condition}
          minPrice={minPrice}
          maxPrice={maxPrice}
          browseBrands={browseBrands}
          onOpenBrands={refreshBrands}
          setParam={setParam}
          setPriceRange={setPriceRange}
          clearAllFilters={clearAllFilters}
          applyFilters={(values) => {
            const p = new URLSearchParams(window.location.search);
            for (const [key,value] of Object.entries(values)) { if (!value || value === 'all') p.delete(key); else p.set(key,value); }
            router.replace(p.size ? `/market?${p}` : '/market', {scroll:false});
          }}
        />
        <div className="gm-feedhead">
          <h2>
            {savedOnly
              ? 'Saved pairs'
              : isCollectors
                ? 'Collectors'
                : type === 'collection' ? 'Showcase'
                : type === 'trade'
                  ? 'Trade floor'
                  : type === 'offer'
                    ? 'Open to offers'
                    : type === 'rare'
                      ? 'Rare pairs'
                      : type === 'buy'
                        ? 'Buy now'
                        : 'All pairs'}{' '}
            <small role="status">{isCollectors ? displayedCollectors.length : filtered.length}{stock.more ? ' shown' : ''}</small>
          </h2>
          {isCollectors || type === 'collection' ? (
            <button className="gm-watch" onClick={() => setParam('type', isCollectors ? 'collection' : 'collectors')}>
              {isCollectors ? 'View pairs' : 'View collectors'} →
            </button>
          ) : reels.length > 0 && (
            <button className="gm-watch" onClick={() => setReel(reels[0])}>
              Stories →
            </button>
          )}
        </div>
        {reel && (
          <ShoeStory
            preferredSize={preferredSize}
            reel={reel}
            close={() => setReel(null)}
            signedIn={signedIn}
            toggle={toggleHeart}
            saved={heartedIds}
          />
        )}
        {sheet === 'post' && <PostSheet close={() => setSheet(null)} />}
        {sheet === 'help' && <MarketHelp close={() => setSheet(null)} />}
      </div>
      <div className="max-w-6xl mx-auto px-4">
        {isCollectors ? (
          displayedCollectors.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm text-muted-foreground">
                {collectors.length === 0
                  ? 'No collections here yet.'
                  : hasActiveFilters
                    ? 'No collectors match these filters.'
                    : 'No collections here yet.'}
              </p>
              <Button
                asChild
                className="mt-4 bg-accent text-accent-foreground font-semibold rounded-full hover:bg-accent/90"
              >
                <Link href="/market/listing/new">List a pair</Link>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {displayedCollectors.map((collector) => {
                const totalForSeller =
                  collectors.find((c) => c.seller_id === collector.seller_id)?.pair_count ??
                  collector.pair_count;
                return (
                  <CollectorCard
                    key={collector.seller_id}
                    collector={collector}
                    showMatchingCount={collectorsFilterActive}
                    totalPairCount={totalForSeller}
                  />
                );
              })}
            </div>
          )
        ) : stock.busy && !stock.rows && hasActiveFilters ? (
          <p role="status" className="py-10 text-center">
            Checking available pairs…
          </p>
        ) : stock.failed && filtered.length === 0 ? null : stock.more && filtered.length === 0 ? (
          <p className="py-4 text-center text-sm">No matches in the pairs loaded so far.</p>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-sm text-muted-foreground">
              {sourceListings.length === 0
                ? 'No pairs here yet. Try a different category.'
                : 'No listings match these filters.'}
            </p>
            <Button
              asChild
              className="mt-4 bg-accent text-accent-foreground font-semibold rounded-full hover:bg-accent/90"
            >
              <Link
                href="/market"
                onClick={() => {
                  setQuery('');
                  setSavedOnly(false);
                }}
              >
                See all pairs
              </Link>
            </Button>
            <Link
              className="block py-4 text-accent"
              href={
                '/market/collect?mode=want&' +
                new URLSearchParams({ size, model: query, brand: brand === 'all' ? '' : brand })
              }
            >
              Add to Wanted →
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-6 sm:gap-x-5 md:grid-cols-3 lg:grid-cols-4">
            {filtered.map((listing) => (
              <MarketListingCard
                preferredSize={preferredSize}
                key={listing.id}
                listing={listing}
                open={() => openPair(listing.id)}
                hearted={heartedIds?.has(listing.id) ?? false}
                onHeartToggle={toggleHeart}
              />
            ))}
          </div>
        )}
        {(stock.more || stock.failed) && (
          <button disabled={stock.busy} onClick={stock.next} className="block py-5 mx-auto text-accent">
            {stock.failed ? 'Some pairs may be missing · Retry search' : stock.busy ? 'Loading…' : 'Load more pairs'}
          </button>
        )}
      </div>
    </div>
  );
}
