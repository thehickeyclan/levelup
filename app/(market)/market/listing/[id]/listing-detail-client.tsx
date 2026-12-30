'use client';

import { useMarketBack } from '@/lib/market/browse-return';
import { requestedSize, selectInStock, sizeSuffix } from '@/apps/mobile/lib/market-intent';
import { saleSteps, sellerSteps, sellerFees, tradeFees } from '@/apps/mobile/lib/market-terms';
import { ReportPair } from '@/components/market/market-stories';
import { safetyTip, dollars } from '@/apps/mobile/lib/market-stories';

import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { ArrowLeft, MessageCircle, Heart, Share2, ChevronLeft, ChevronRight, X, Expand } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ListingSellerCard } from '@/components/market/listing-seller-card';
import { listingConditionDisplay } from '@/lib/market/wear-state';
import { listingHeroImageUrl, type MarketListingImageRow } from '@/lib/market/listing-images';
import { resolveSellerDisplayName } from '@/lib/market/seller';
import { formatListingColorLabel } from '@/lib/market/color-family';
import { VaultShare } from '@/components/market/vault-share';
import { ListingTypeQuickActions } from '@/components/market/listing-type-quick-actions';
import { normalizeDisclosureTags, disclosureTagByCode } from '@/lib/market/disclosure-tags';
import type { ValueEvidence, ValueReference } from '@/lib/market/value-reference';
import {
  collectionAcceptsOffers,
  isCollectionListingType,
  sellAcceptsOffers,
} from '@/lib/market/accepts-offers';
import type { MarketListingType } from '@/lib/market/listing-type-options';
import type { MarketSellerStats } from '@/lib/market/seller-reputation';
import { SellerPurchaseNotesCard } from '@/components/market/collection-purchase-notes';
import { ListingSizePicker } from '@/components/market/listing-size-picker';
import {
  formatListingSizesLabel,
  formatMarketShoeSizeDual,
  supportsMultiSizeInventory,
  type ListingSizeRow,
} from '@/lib/market/listing-sizes';

import { copyTextToClipboard } from '@/lib/copy-to-clipboard';

import { PairDescription } from '@/components/market/pair-description';

const ListingQaSection = dynamic(
  () =>
    import('@/components/market/listing-qa-section').then((m) => ({
      default: m.ListingQaSection,
    })),
  { ssr: false },
);

type MarketListingShareInput = {
  id?: string;
  title?: string | null;
  brand?: string | null;
  model?: string | null;
  size?: number | string | null;
  price_cents?: number | null;
  listing_type?: string | null;
  accepts_offers?: boolean | null;
};

function marketListingShareUrl(
  listingId: string,
  origin = 'https://www.wrestlingguild.com',
  coverVersion?: string,
) {
  const url = `${origin.replace(/\/$/, '')}/share/listing/${listingId}`;
  return coverVersion ? `${url}?cover=${encodeURIComponent(coverVersion)}` : url;
}

function marketListingShareTitle(listing: MarketListingShareInput) {
  const brand = listing.brand?.trim();
  const model = listing.model?.trim() || listing.title?.trim();
  return [brand, model].filter(Boolean).join(' ') || 'Guild Market listing';
}

function marketListingShareStatus(listing: MarketListingShareInput) {
  if (listing.price_cents != null) return dollars(listing.price_cents);
  if (listing.listing_type === 'trade') return 'Open to trade';
  if (listing.listing_type === 'collection' || listing.listing_type === 'vault') {
    return listing.accepts_offers === false ? 'Guild Collection' : 'Guild Collection · offers welcome';
  }
  return 'Make an offer';
}

function marketListingShareMessage(
  listing: MarketListingShareInput & { id: string },
  origin = 'https://www.wrestlingguild.com',
  coverVersion?: string,
) {
  const details = [listing.size ? `Size ${listing.size}` : null, marketListingShareStatus(listing)]
    .filter(Boolean)
    .join(' · ');
  return [
    marketListingShareTitle(listing),
    details,
    'See it on Guild Market:',
    marketListingShareUrl(listing.id, origin, coverVersion),
  ]
    .filter(Boolean)
    .join('\n');
}

import { Protection } from '@/components/market/protection';
import { ListingDMButton } from '@/components/market/listing-dm-button';
import { Sheet } from '@/components/market/market-stories';
import { dealOptions } from '@/apps/mobile/lib/market-guide';
import { OfferFormClient } from './offer/offer-form-client';
import { RelatedPairs } from '@/components/market/related-pairs';
export default function ListingDetailClient({ children }: { children?: React.ReactNode } = {}) {
  const params = useParams();
  const preferredSize = useSearchParams().get('size');
  const id = params.id as string;
  const marketBack = useMarketBack(id);

  const [offering, offer] = useState(false);
  const [offerSent, setOfferSent] = useState(false);
  const [data, setData] = useState<{
    listing: Record<string, unknown>;
    seller: { id: string; displayName: string; school?: string | null };
    sellerStats: MarketSellerStats | null;
    pending_offer_count: number;
    value_reference?: ValueReference | null;
    value_evidence?: ValueEvidence | null;
    reprice_hint?: { ratio: number; message: string } | null;
    following?: boolean;
    follower_count?: number;
    viewer?: {
      authenticated?: boolean;
      isSeller: boolean;
      can_change_mode?: boolean;
      mode_blocked_reason?: string | null;
      active_trade_id?: string | null;
    };
  } | null>(null);
  const [activeImage, setActiveImage] = useState(0);
  const [following, setFollowing] = useState(false);
  const [followBusy, setFollowBusy] = useState(false);
  const [inventorySizes, setInventorySizes] = useState<ListingSizeRow[]>([]);
  const selectedSizeUs = selectInStock(inventorySizes, preferredSize);
  const selectSize = (value: number) => {
    const url = new URL(window.location.href);
    url.searchParams.set('size', String(value));
    window.history.replaceState(null, '', url);
  };
  const [loadError, setLoadError] = useState<string | null>(null);
  const gallery = useRef<HTMLDivElement>(null);
  const zoom = useRef<HTMLDialogElement>(null);
  const [magnify, setMagnify] = useState(false);
  const [storyOpen, setStoryOpen] = useState(false);
  const [shareStatus, setShareStatus] = useState<'idle' | 'copied' | 'shared'>('idle');

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setOfferSent(q.get('offered') === 'true' || q.get('offer') === 'sent');
  }, []);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    void fetch(`/api/market/listings/${id}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok || !d.listing) {
          throw new Error((d.error as string) || 'Listing not found');
        }
        return d;
      })
      .then((d) => {
        if (cancelled) return;
        setData(d);
        if (
          d.viewer?.isSeller &&
          d.listing.status === 'active' &&
          new URLSearchParams(location.search).get('published') === '1'
        ) {
          setStoryOpen(true);
          window.history.replaceState(window.history.state, '', location.pathname);
        }
        setFollowing(Boolean(d.following));
        setActiveImage(0);
        const sizes = (d.sizes as ListingSizeRow[] | undefined) ?? [];
        const listingWear = (d.listing.wear_state as string) || 'used';
        const multiSize = supportsMultiSizeInventory(listingWear);
        setInventorySizes(multiSize ? sizes : []);
      })
      .catch((err) => {
        if (cancelled) return;
        setData(null);
        setLoadError(err instanceof Error ? err.message : 'Could not load listing');
      });
    return () => { cancelled = true; };
  }, [id]);

  const toggleFollow = async () => {
    if (!data || data.viewer?.isSeller) return;
    setFollowBusy(true);
    const wasFollowing = following;
    setFollowing(!wasFollowing);
    try {
      const res = await fetch(`/api/market/listings/${id}/follow`, {
        method: wasFollowing ? 'DELETE' : 'POST',
      });
      if (!res.ok) {
        setFollowing(wasFollowing);
        const d = await res.json();
        throw new Error(d.error || 'Failed');
      }
      setData((prev) =>
        prev
          ? {
              ...prev,
              following: !wasFollowing,
              follower_count: Math.max(0, (prev.follower_count ?? 0) + (wasFollowing ? -1 : 1)),
            }
          : prev,
      );
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Failed');
    } finally {
      setFollowBusy(false);
    }
  };

  if (loadError) {
    return (
      <div className="px-4 py-8 max-w-4xl mx-auto bg-background min-h-screen space-y-4">
        <Link
          href="/market/my-listings"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
          My Vault
        </Link>
        <p className="text-destructive">{loadError}</p>
        <Button asChild variant="outline">
          <Link href="/market/my-listings">Back to My Vault</Link>
        </Button>
      </div>
    );
  }

  if (!data?.listing) {
    return (
      <div className="px-4 py-8 max-w-4xl mx-auto bg-background min-h-screen">
        <Link
          href={marketBack}
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
          Back
        </Link>
        {children ?? <p className="mt-4 text-muted-foreground">Loading listing…</p>}
      </div>
    );
  }

  const l = data.listing;
  const images = ((l.market_listing_images as MarketListingImageRow[] | undefined) ?? []).sort(
    (a, b) => a.display_order - b.display_order,
  );
  const activeImg = images[activeImage];
  const priceCents = l.price_cents as number | null;
  const shippingCents = (l.shipping_cents as number) ?? 0;
  const rawListingType = (l.listing_type as string) || 'sell';
  const listingType = (rawListingType === 'vault' ? 'collection' : rawListingType) as MarketListingType;
  const isCollection = isCollectionListingType(rawListingType);
  const isActive = l.status === 'active';
  const openToTrade = Boolean(l.open_to_trade);
  const sellOffersOpen = sellAcceptsOffers({
    listing_type: listingType,
    price_cents: priceCents,
    accepts_offers: l.accepts_offers as boolean | null,
  });
  const collectionOffersOpen =
    isCollection &&
    collectionAcceptsOffers({
      listing_type: rawListingType,
      accepts_offers: l.accepts_offers as boolean | null,
    });
  const wearState = (l.wear_state as 'bnib' | 'new_no_box' | 'used') || 'used';
  const conditionBase = listingConditionDisplay(wearState, l.condition as string);
  const viewsCount = (l.views_count as number) ?? 0;
  const offerCount = data.pending_offer_count ?? 0;
  const followerCount = data.follower_count ?? 0;
  const isSeller = Boolean(data.viewer?.isSeller);
  const canEdit = isSeller && (l.status === 'active' || l.status === 'draft' || l.status === 'archived');

  const stats: MarketSellerStats = data.sellerStats ?? {
    salesCount: 0,
    reviewCount: 0,
    averageRating: null,
    positivePercent: null,
    memberSince: null,
  };

  const sellerId = String(data.seller?.id ?? l.seller_id ?? '');
  const sellerDisplayName = resolveSellerDisplayName(
    data.seller
      ? {
          id: sellerId,
          displayName: data.seller.displayName,
          role: 'unknown',
          school: data.seller.school ?? null,
        }
      : null,
    sellerId,
  );

  const colorLabel = formatListingColorLabel(l.color_family as string | null, l.colorway as string | null);
  const sizeLabel = (() => {
    if (supportsMultiSizeInventory(wearState)) {
      if (inventorySizes.length > 0) return formatListingSizesLabel(inventorySizes);
      return null;
    }
    return l.size != null ? formatMarketShoeSizeDual(Number(l.size)) : null;
  })();
  const displayTitle = (l.model as string)?.trim() || (l.title as string);
  const disclosureTags = normalizeDisclosureTags((l as { disclosure_tags?: unknown }).disclosure_tags) ?? [];
  const isTradeOnly = listingType === 'trade';
  const showTradeOnlyCta = isActive && isTradeOnly && !isSeller;
  const showCollectionOfferCta = isActive && !isSeller && collectionOffersOpen;
  const showMakeOfferCta =
    isActive && !isSeller && !collectionOffersOpen && !isTradeOnly && !isCollection && priceCents == null;
  const showSellMakeOfferCta =
    isActive && !isSeller && listingType === 'sell' && !isCollection && priceCents != null && sellOffersOpen;
  const showBuyCta =
    isActive && !isSeller && !collectionOffersOpen && !isTradeOnly && !isCollection && priceCents != null;

  async function shareListing() {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://www.wrestlingguild.com';
    const coverVersion = images[0]?.id;
    const url = marketListingShareUrl(id, origin, coverVersion);
    const title = marketListingShareTitle({
      title: l.title as string | undefined,
      brand: l.brand as string | null,
      model: l.model as string | null,
    });
    const text = marketListingShareMessage(
      {
        id,
        title: l.title as string | undefined,
        brand: l.brand as string | null,
        model: l.model as string | null,
        size: sizeLabel,
        price_cents: priceCents,
        listing_type: listingType,
        accepts_offers: l.accepts_offers as boolean | null,
      },
      origin,
      coverVersion,
    );

    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title, text, url });
        setShareStatus('shared');
      } else {
        const copied = await copyTextToClipboard(text);
        setShareStatus(copied ? 'copied' : 'idle');
      }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      const copied = await copyTextToClipboard(text);
      setShareStatus(copied ? 'copied' : 'idle');
    } finally {
      window.setTimeout(() => setShareStatus('idle'), 2200);
    }
  }

  const checkoutHref =
    inventorySizes.length > 0 && selectedSizeUs != null
      ? `/market/listing/${id}/checkout?size=${selectedSizeUs}`
      : `/market/listing/${id}/checkout`;
  const needsSizeSelection =
    inventorySizes.length > 0 && supportsMultiSizeInventory(wearState) && selectedSizeUs == null;

  const showOffer = showCollectionOfferCta || showMakeOfferCta || showSellMakeOfferCta;
  const showTrade = showTradeOnlyCta || ((showBuyCta || showOffer) && openToTrade);
  const choices = dealOptions({
    id,
    listing_type: rawListingType,
    price_cents: priceCents,
    open_to_trade: openToTrade,
    accepts_offers: l.accepts_offers as boolean,
  });
  const viewerId = (data.viewer as { id?: string })?.id;
  const pairSize = sizeSuffix(selectedSizeUs ?? preferredSize);
  const askPath = '/market/listing/' + id + '/offer' + pairSize;
  const signIn = '/login?redirect=' + encodeURIComponent(askPath);
  const description = typeof l.seller_notes === 'string' ? l.seller_notes : '';
  const title = [l.brand, displayTitle].filter(Boolean).join(' ');
  const status = !isActive
    ? String(l.status).replaceAll('_', ' ')
    : isTradeOnly
      ? 'Trade only'
      : isCollection
        ? collectionOffersOpen
          ? 'Open to offers'
          : 'Collection only'
        : priceCents == null
          ? 'Open to offers'
          : dollars(priceCents);
  const moveTo = (index: number) => {
    const rail = gallery.current;
    if (rail) rail.scrollLeft = rail.clientWidth * index;
    setActiveImage(index);
    setMagnify(false);
  };
  const arrows = images.length > 1 && (
    <>
      <button
        type="button"
        className="gp-prev"
        aria-label="Previous photo"
        onClick={() => moveTo((activeImage + images.length - 1) % images.length)}
      >
        <ChevronLeft />
      </button>
      <button
        type="button"
        className="gp-next"
        aria-label="Next photo"
        onClick={() => moveTo((activeImage + 1) % images.length)}
      >
        <ChevronRight />
      </button>
    </>
  );
  return (
    <div className="gm-store gp-root">
      <div className="gp-wrap">
        <div className="gp-top">
          <Link href={marketBack}>
            <ArrowLeft size={19} />{' '}
            <span>
              <span className="hidden min-[380px]:inline">Guild </span>Market
            </span>
          </Link>
          <div>
            {data.viewer?.authenticated && (
              <Link href="/messages?filter=market" aria-label="Market messages" title="Market messages">
                <MessageCircle size={21} />
              </Link>
            )}
            {canEdit && <Link href={`/market/listing/${id}/edit`}>Edit</Link>}
            {!isSeller && isActive && (
              <button
                aria-label={following ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={following}
                disabled={followBusy}
                onClick={() => void toggleFollow()}
              >
                <Heart size={21} fill={following ? '#dfbb78' : 'none'} />
              </button>
            )}
            {isActive && (
              <button
                aria-label="Share this listing"
                onClick={() => (isSeller ? setStoryOpen(true) : void shareListing())}
              >
                <Share2 size={19} />
                {shareStatus === 'copied' ? 'Copied' : 'Share'}
              </button>
            )}
          </div>
        </div>
        {storyOpen && isActive && isSeller && (
          <VaultShare key={id} id={id} close={() => setStoryOpen(false)} />
        )}
        {offerSent && (
          <Link className="block p-3 text-accent" href="/market/offers">
            Offer sent · View offers
          </Link>
        )}
        <div className="gp-columns">
          <div className="gp-media">
            <div className="relative">
              <div
                className="gp-rail"
                ref={gallery}
                onScroll={(e) => {
                  const rail = e.currentTarget;
                  if (rail.clientWidth)
                    setActiveImage(
                      Math.max(
                        0,
                        Math.min(images.length - 1, Math.round(rail.scrollLeft / rail.clientWidth)),
                      ),
                    );
                }}
              >
                {images.map((img, i) => (
                  <button
                    key={img.id ?? i}
                    aria-label={`Open original photo ${i + 1}`}
                    onClick={() => {
                      setMagnify(false);
                      zoom.current?.showModal();
                    }}
                  >
                    <img
                      alt={`${title}, photo ${i + 1}`}
                      src={listingHeroImageUrl(img, i === 0) ?? img.public_url}
                    />
                  </button>
                ))}
                {!images.length && <p className="m-auto">No photo</p>}
              </div>
              {arrows}
              {images.length > 0 && (
                <span className="gp-count">
                  <Expand size={14} />
                  {activeImage + 1} / {images.length}
                </span>
              )}
            </div>
            <dialog className="gp-zoom" ref={zoom}>
              <button className="gp-close" aria-label="Close photo" onClick={() => zoom.current?.close()}>
                <X />
              </button>
              {arrows}
              {activeImg && (
                <button
                  className="gp-original"
                  aria-label="Zoom original photo"
                  onClick={() => setMagnify(!magnify)}
                >
                  <img
                    src={activeImg.public_url}
                    alt={title}
                    style={magnify ? { maxWidth: 'none', width: '200%', height: 'auto' } : {}}
                  />
                </button>
              )}
            </dialog>
            {images.length > 1 && (
              <div className="gp-thumbs">
                {images.map((img, i) => (
                  <button
                    aria-label={`Photo ${i + 1}`}
                    key={img.id ?? i}
                    aria-pressed={activeImage === i}
                    onClick={() => moveTo(i)}
                  >
                    <img src={img.public_url} alt="" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="gp-info">
            <div>
              <p className="gm-kicker">{String(l.brand || '')}</p>
              <h1>{displayTitle}</h1>
              <div className="gp-meta">
                {[sizeLabel || formatMarketShoeSizeDual(l.size as number), conditionBase, colorLabel]
                  .filter(Boolean)
                  .join(' · ')}
              </div>
              {!!disclosureTags.length && (
                <p className="text-accent text-sm font-bold mt-2">
                  {disclosureTags.map((c) => disclosureTagByCode(c)?.buyer).join(' · ')}
                </p>
              )}
            </div>
            {(!isSeller || !isActive || (!isCollection && !isTradeOnly && priceCents != null)) && (
              <div className="gp-price">
                {status}
                {isActive && !isTradeOnly && !isCollection && priceCents != null && (
                  <span>
                    {shippingCents > 0 ? ' + ' + dollars(shippingCents) + ' shipping' : 'Shipping included'}
                  </span>
                )}
              </div>
            )}
            {isActive && choices.buy && choices.availability && !l.reserved && (
              <p className="text-sm text-accent">{choices.availability}</p>
            )}
            {isActive && !choices.buy && choices.cash && !l.reserved && (
              <p className="text-sm text-muted-foreground">
                {openToTrade ? 'Trades welcome · ' : ''}
                {shippingCents ? dollars(shippingCents) + ' shipping' : 'Shipping included'}
              </p>
            )}
            {isSeller && canEdit && isActive ? (
              <div className="rounded-xl border border-border bg-card p-3">
                <ListingTypeQuickActions
                  listingId={id}
                  name={[l.brand, l.model].filter(Boolean).join(' ')}
                  pair={{
                    listing_type: rawListingType,
                    price_cents: priceCents,
                    accepts_offers: l.accepts_offers as boolean | null,
                    open_to_trade: Boolean(l.open_to_trade),
                  }}
                  modeBlockedReason={
                    data.viewer?.can_change_mode === false ? data.viewer.mode_blocked_reason : null
                  }
                  activeTradeId={data.viewer?.active_trade_id ?? null}
                  onUpdated={(patch) => {
                    setData((prev) =>
                      prev
                        ? {
                            ...prev,
                            listing: {
                              ...prev.listing,
                              ...patch,
                            },
                            viewer: {
                              ...prev.viewer,
                              isSeller: prev.viewer?.isSeller ?? true,
                              can_change_mode: true,
                              mode_blocked_reason: null,
                              active_trade_id: null,
                            },
                          }
                        : prev,
                    );
                  }}
                />
              </div>
            ) : null}

            {(showBuyCta || showOffer) && inventorySizes.length > 0 && (
              <div id="size-choice">
                <ListingSizePicker
                  sizes={inventorySizes}
                  value={selectedSizeUs}
                  onChange={selectSize}
                />
              </div>
            )}
            {!!l.reserved && (
              <div className="market-panel">
                {l.reservedForViewer ? (
                  <Link className="market-action" href="/market/orders">
                    Check my orders
                  </Link>
                ) : (
                  <p>Reserved · Check back later</p>
                )}
              </div>
            )}
            {!l.reserved && (showBuyCta || showOffer || showTrade) && (
              <div className="gp-bar">
                {showBuyCta &&
                  (needsSizeSelection ? (
                    <a href="#size-choice">Choose size</a>
                  ) : (
                    <Link href={checkoutHref}>Buy Now</Link>
                  ))}
                {choices.action &&
                  (viewerId ? (
                    <button type="button" aria-haspopup="dialog" onClick={() => offer(true)}>
                      {choices.action}
                    </button>
                  ) : (
                    <Link href={signIn}>{choices.action}</Link>
                  ))}
              </div>
            )}
            {!isSeller &&
              isActive &&
              !l.reserved &&
              (showBuyCta || showOffer || showTrade) &&
              (viewerId ? (
                <ListingDMButton listingId={id} compact />
              ) : (
                <Link
                  className="text-sm font-semibold py-3 text-center"
                  href={'/login?redirect=' + encodeURIComponent('/market/listing/' + id + pairSize)}
                >
                  Message Seller · Private DM
                </Link>
              ))}
            <Protection />
            {offering && viewerId && (
              <Sheet label="Make offer" close={() => offer(false)}>
                <div className="gv-panel gm-offer-panel">
                  <OfferFormClient
                    key={id}
                    listingId={id}
                    currentUserId={viewerId}
                    allowsCash={choices.cash}
                    allowsTrade={choices.trade}
                    defaultTrade={!choices.cash}
                    pendingOffer={null}
                    myListings={[]}
                    embedded
                    initialSize={selectedSizeUs ?? requestedSize(preferredSize)}
                    listing={{
                      id,
                      model: displayTitle,
                      title,
                      brand: String(l.brand || ''),
                      size: Number(l.size),
                      conditionLabel: conditionBase || '',
                      imageUrl: images[0]?.public_url || null,
                      listingType,
                      priceCents,
                      shippingCents,
                      sizes: inventorySizes.filter((x) => x.quantity > 0).map((x) => x.size_us),
                      soldOut: inventorySizes.length > 0 && !inventorySizes.some((row) => row.quantity > 0),
                    }}
                  />
                </div>
              </Sheet>
            )}
            <ListingSellerCard sellerId={sellerId} displayName={sellerDisplayName} stats={stats} />
            <PairDescription
              key={'description-' + id}
              id={id}
              text={description}
              editable={canEdit && !l.reserved}
              original={String(l.legacy_description ?? l.seller_notes_review ?? description)}
              legacy={l.description_provenance === 'legacy'}
            />
            {Array.isArray(l.model_facts) && l.model_facts.length > 0 && <section>
              <h2 className="text-lg font-semibold">About this shoe</h2>
              <ul className="mt-2 space-y-1 text-sm text-neutral-300">{(l.model_facts as string[]).map(fact => <li key={fact}>{fact}</li>)}</ul>
            </section>}
            <h2 className="text-lg font-semibold">Public questions</h2>
            {sellerId && (
              <ListingQaSection
                key={'questions-' + id}
                preferredSize={selectedSizeUs ?? requestedSize(preferredSize)}
                listingId={id}
                sellerId={sellerId}
                allowDM={isActive && (!isCollection || (collectionOffersOpen && l.accepts_offers !== false))}
                currentUserId={(data.viewer as { id?: string } | undefined)?.id ?? null}
              />
            )}
            {isSeller && (
              <Link className="text-sm text-muted-foreground" href={`/market/offers?listing=${id}`}>
                {viewsCount} views · {followerCount} saves · {offerCount} offers →
              </Link>
            )}
            {!isSeller && (
              <div className="text-xs text-muted-foreground space-y-2">
                <p>{safetyTip}</p>
                <ReportPair key={id} id={id} preferredSize={selectedSizeUs ?? requestedSize(preferredSize)} signedIn={!!data.viewer?.authenticated} />
              </div>
            )}
            {isSeller && (
              <details>
                <summary>Pricing &amp; private notes</summary>
                {isSeller && data.reprice_hint ? (
                  <div className="rounded-xl border border-amber-500/40 border-l-4 border-l-amber-500 bg-amber-500/5 px-4 py-3">
                    <p className="text-xs font-medium text-amber-500">Priced above the reference</p>
                    <p className="text-[11px] text-muted-foreground mt-1">{data.reprice_hint.message}</p>
                  </div>
                ) : null}

                {data.value_reference ? (
                  <div className="rounded-xl border border-border border-l-4 border-l-accent bg-card px-4 py-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="text-xs font-medium text-accent">
                        {isCollection ? 'Guild market value' : 'Guild sold-price reference'}
                      </p>
                      <p className="text-base font-bold text-foreground">
                        ~${Math.round(data.value_reference.mid_cents / 100)}
                        {data.value_reference.low_cents != null && data.value_reference.high_cents != null ? (
                          <span className="ml-1.5 text-xs font-normal text-muted-foreground">
                            ${Math.round(data.value_reference.low_cents / 100)}–$
                            {Math.round(data.value_reference.high_cents / 100)}
                          </span>
                        ) : null}
                      </p>
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      {data.value_reference.source_label}
                      {data.value_reference.detail_label ? ` · ${data.value_reference.detail_label}` : ''}
                    </p>
                    {data.value_reference.stock_caveat ? (
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {data.value_reference.stock_caveat}
                      </p>
                    ) : null}
                  </div>
                ) : data.value_evidence ? (
                  <div className="rounded-xl border border-border border-l-4 border-l-muted-foreground/40 bg-card px-4 py-3">
                    <p className="text-xs font-medium text-muted-foreground">
                      {isCollection ? 'Guild market evidence' : 'Guild sold-price evidence'}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">{data.value_evidence.reason}</p>
                    {data.value_evidence.lines.map((line) => (
                      <p key={line} className="text-[11px] text-foreground mt-1">
                        {line}
                      </p>
                    ))}
                    <p className="text-[11px] text-muted-foreground mt-1">
                      {data.value_evidence.source_label}
                    </p>
                    {data.value_evidence.stock_caveat ? (
                      <p className="text-[11px] text-muted-foreground mt-1">
                        {data.value_evidence.stock_caveat}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <SellerPurchaseNotesCard listing={l} />
              </details>
            )}
            {!!l.collector_notes && (
              <details>
                <summary>Collector notes</summary>
                <p>{String(l.collector_notes)}</p>
              </details>
            )}
          </div>
        </div>
        {isActive && <RelatedPairs id={id} brand={String(l.brand || '')} />}
      </div>
    </div>
  );
}
