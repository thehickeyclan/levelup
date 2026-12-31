'use client';
import { separateShippingNotice, nonbindingOfferNotice } from '@/apps/mobile/lib/separate-shipping';

import { calcMarketFees, NEW_SALE_MINIMUM_CENTS } from '@/apps/mobile/lib/market-fees';
import { totals } from '@/apps/mobile/lib/market-guide';
import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Plus } from 'lucide-react';
import { BackLink } from '@/components/back-link';
import { MessageThread } from '@/components/guild/message-thread';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { QuickTradeListingSheet } from '@/components/market/quick-trade-listing-sheet';
import { formatMarketShoeSizeDual } from '@/lib/market/listing-sizes';
import { calcMarketTradeFees } from '@/lib/market/fees';
import { dollars, safetyTip } from '@/apps/mobile/lib/market-stories';
import { cn } from '@/lib/utils';

export type OfferMode = 'cash' | 'trade' | 'cash_and_trade';

export type OfferListingSummary = {
  id: string;
  title: string;
  brand: string;
  model: string;
  size: number;
  conditionLabel: string;
  modelYear?: number | null;
  imageUrl: string | null;
  listingType?: string;
  priceCents?: number | null;
  shippingCents?: number;
  sizes?: number[];
  soldOut?: boolean;
};

const OFFER_MODES: { id: OfferMode; label: string }[] = [
  { id: 'cash', label: 'Cash' },
  { id: 'trade', label: 'Trade' },
  { id: 'cash_and_trade', label: 'Trade + Cash' },
];

export type PendingOfferSummary = {
  id: string;
  offer_type: string;
  amount_cents: number | null;
  status: string;
  thread_id: string | null;
  quoteRequired?: boolean;
};

export function OfferFormClient({
  listingId,
  listing,
  myListings,
  defaultTrade,
  allowsTrade,
  allowsCash,
  currentUserId,
  pendingOffer,
  embedded = false,
  initialSize,
  justSent = false,
}: {
  listingId: string;
  listing: OfferListingSummary;
  myListings: OfferListingSummary[];
  defaultTrade: boolean;
  allowsTrade: boolean;
  allowsCash: boolean;
  currentUserId: string;
  pendingOffer: PendingOfferSummary | null;
  embedded?: boolean;
  initialSize?: number | null;
  justSent?: boolean;
}) {
  const router = useRouter();
  const [offerMode, setOfferMode] = useState<OfferMode>(defaultTrade ? 'trade' : 'cash');
  const [size, setSize] = useState(
    initialSize
      ? listing.sizes?.includes(initialSize) ? String(initialSize) : ''
      : listing.sizes?.length === 1 ? String(listing.sizes[0]) : '',
  );
  const [amount, setAmount] = useState('');
  const [tradeListingId, setTradeListingId] = useState<string | null>(null);
  const [myTradeListings, setMyTradeListings] = useState(myListings);
  const [showQuickList, setShowQuickList] = useState(false);
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const multiple = allowsCash && allowsTrade;
  const [choosing, setChoosing] = useState(multiple && !defaultTrade);
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, reload] = useState(0);
  const showCash = offerMode === 'cash' || offerMode === 'cash_and_trade';
  const showTrade = offerMode === 'trade' || offerMode === 'cash_and_trade';

  useEffect(() => {
    if (!embedded || !showTrade) return;
    const controller = new AbortController();
    setLoadFailed(false);
    fetch('/api/market/listings?seller=me&status=active&exclude=' + listingId + '&limit=150', {
      signal: controller.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then(({ listings }) =>
        setMyTradeListings((prev) => [
          ...prev,
          ...listings
            .filter((x: OfferListingSummary) => x.id !== listingId && !prev.some((i) => i.id === x.id))
            .map((x: Record<string, any>) => ({
              ...x,
              conditionLabel:
                x.wear_state === 'bnib' ? 'New in box' : String(x.condition || '').replaceAll('_', ' '),
              imageUrl: x.primary_image_url,
            })),
        ]),
      )
      .catch(() => {
        if (!controller.signal.aborted) setLoadFailed(true);
      });
    return () => controller.abort();
  }, [listingId, embedded, showTrade, retry]);
  const validation = useMemo(() => {
    const errs: Record<string, string> = {};
    if (showCash) {
      const n = Number(amount);
      if (!/^\d+(?:\.\d{1,2})?$/.test(amount) || !Number.isSafeInteger(Math.round(n * 100)) || n < (showTrade?1:NEW_SALE_MINIMUM_CENTS/100)) {
        errs.amount = showTrade?'Enter at least $1':'Minimum cash sale $25';
      }
    }
    if (showTrade && !tradeListingId) {
      errs.trade = 'Choose a pair from My Vault';
    }
    return errs;
  }, [amount, showCash, showTrade, tradeListingId]);

  const selectedPair = myTradeListings.find((row) => row.id === tradeListingId);
  const estimate = totals(
    showCash && !validation.amount ? Math.round(Number(amount) * 100) : 0,
    listing.shippingCents || 0,
    showTrade,
  );
  const canSubmit = !listing.soldOut && (!listing.sizes?.length || !!size) && !submitting && Object.keys(validation).length === 0;

  const submit = async () => {
    setFieldErrors(validation);
    if (Object.keys(validation).length) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/market/offers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId,
          sizeUs: size || undefined,
          offerType: offerMode,
          amountCents: showCash ? Math.round(Number(amount) * 100) : undefined,
          tradeListingId: showTrade ? tradeListingId : undefined,
          message: message.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to send offer');
      if (data.threadId) {
        router.push('/messages?thread=' + data.threadId);
        return;
      }
      router.push(`/market/listing/${listingId}/offer?${showTrade ? 'trade=1&' : ''}sent=1`);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to send offer');
    } finally {
      setSubmitting(false);
    }
  };

  if (pendingOffer) {
    const typeLabel =
      pendingOffer.offer_type === 'cash_and_trade'
        ? 'Trade + Cash'
        : pendingOffer.offer_type === 'trade'
          ? 'Trade'
          : 'Cash';

    return (
      <div className="gm-store gp-root">
        <div className="max-w-lg mx-auto p-4 space-y-4">
          {!embedded && <BackLink fallbackHref={`/market/listing/${listingId}`} label="Back to listing" />}
          {multiple && (
            <button className="min-h-11 text-accent font-semibold" onClick={() => setChoosing(true)}>
              ‹ Change offer type
            </button>
          )}
          {loadFailed && <button onClick={() => reload((x) => x + 1)}>Couldn’t load the Vault. Retry</button>}

          {justSent ? (
            <p className="text-sm text-accent bg-accent/10 border border-accent/30 rounded-xl p-3">
              Offer sent — seller has been notified.
            </p>
          ) : null}

          <div className="rounded-xl border border-border bg-card/80 p-4 space-y-2">
            <p className="text-sm font-medium text-foreground">Your offer</p>
            <p className="text-xs text-muted-foreground capitalize">{typeLabel}</p>
            {pendingOffer.amount_cents != null ? (
              <p className="text-2xl font-bold text-accent">
                ${(pendingOffer.amount_cents / 100).toFixed(2)}
              </p>
            ) : null}
            {pendingOffer.quoteRequired && <p>{separateShippingNotice} {nonbindingOfferNotice}</p>}<p className="text-xs text-muted-foreground capitalize">Status: {pendingOffer.status}</p>
          </div>

          {pendingOffer.thread_id ? (
            <div className="space-y-2">
              <h3 className="text-sm font-medium text-muted-foreground">Message seller</h3>
              <MessageThread
                threadId={pendingOffer.thread_id}
                currentUserId={currentUserId}
                placeholder="Reply or follow up on your offer…"
                maxHeight="280px"
                showSenderName
              />
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  if (choosing)
    return (
      <div className="space-y-3">
        <h2 className="pr-8 text-2xl font-bold">What would you like to offer?</h2>
        {OFFER_MODES.map((m) => (
          <button
            key={m.id}
            className="w-full rounded-2xl border border-border bg-card p-4 text-left font-bold"
            onClick={() => {
              setOfferMode(m.id);
              setChoosing(false);
            }}
          >
            {m.label}
            <span aria-hidden className="float-right text-accent">
              ›
            </span>
          </button>
        ))}
      </div>
    );
  return (
    <div className={embedded ? '' : 'gm-store gp-root'}>
      <div className="max-w-lg mx-auto p-4 space-y-4">
        {!embedded && <BackLink fallbackHref={`/market/listing/${listingId}`} label="Back to listing" />}
        {multiple && (
          <button className="min-h-11 text-accent font-semibold" onClick={() => setChoosing(true)}>
            ‹ Change offer type
          </button>
        )}
        {loadFailed && <button onClick={() => reload((x) => x + 1)}>Couldn’t load the Vault. Retry</button>}

        <div className="flex gap-3 rounded-xl border border-border bg-card/80 p-3">
          <div className="w-20 h-20 rounded-xl bg-card shrink-0 overflow-hidden">
            {listing.imageUrl ? (
              <img src={listing.imageUrl} alt="" className="w-full h-full object-cover" />
            ) : null}
          </div>
          <div className="min-w-0">
            <p className="font-semibold truncate">{listing.model || listing.title}</p>
            <p className="text-xs text-accent font-medium mt-0.5">{listing.brand}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {listing.soldOut ? 'Sold out' : listing.sizes && listing.sizes.length > 0 && !size
                ? 'Choose a size'
                : formatMarketShoeSizeDual(size ? Number(size) : listing.size)}
              {listing.conditionLabel ? ` · ${listing.conditionLabel}` : ''}
            </p>
          </div>
        </div>

        <p className="text-sm text-muted-foreground">
          {listing.priceCents != null && listing.listingType === 'sell'
            ? `Listed at $${(listing.priceCents / 100).toFixed(2)}`
            : 'No set price — the seller will review your offer'}
        </p>

        {showCash && <p className="text-sm">{separateShippingNotice}</p>}
        {!!listing.sizes?.length && (listing.sizes.length > 1 || !size) && (
          <label className="block">
            US men’s size
            <select
              className="w-full rounded-xl p-3 bg-card border border-border"
              value={size}
              onChange={(e) => setSize(e.target.value)}
            >
              <option value="">Select size</option>
              {listing.sizes.map((n) => (
                <option key={n} value={n}>
                  {formatMarketShoeSizeDual(n)}
                </option>
              ))}
            </select>
          </label>
        )}
        {showCash ? (
          <div>
            <Label htmlFor="offer-amount">Your offer</Label>
            <div className="relative mt-1">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-2xl font-semibold text-muted-foreground">
                $
              </span>
              <Input
                id="offer-amount"
                className="text-center text-2xl font-semibold pl-10 h-14"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))}
                placeholder="0"
              />
            </div>
            {fieldErrors.amount ? (
              <p className="text-xs text-destructive mt-1">{fieldErrors.amount}</p>
            ) : (
              <p className="text-xs text-muted-foreground mt-1">Minimum {showTrade?'$1':'$25'}</p>
            )}
          </div>
        ) : null}

        {showTrade ? (
          <div className="space-y-2">
            <Label>Choose a pair from My Vault</Label>
            {myTradeListings.length > 0 ? (
              <div className="flex gap-3 overflow-x-auto pb-1 -mx-1 px-1">
                {myTradeListings.map((item) => {
                  const selected = tradeListingId === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTradeListingId(item.id)}
                      className={cn(
                        'shrink-0 w-28 rounded-xl border overflow-hidden text-left transition-colors',
                        selected ? 'border-accent ring-1 ring-accent' : 'border-border',
                      )}
                    >
                      <div className="aspect-square bg-card">
                        {item.imageUrl ? (
                          <img src={item.imageUrl} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] text-muted-foreground">
                            No photo
                          </div>
                        )}
                      </div>
                      <div className="p-2 bg-card/60">
                        <p className="text-xs font-medium truncate">{item.model || item.title}</p>
                        <p className="text-[10px] text-muted-foreground">
                          {formatMarketShoeSizeDual(item.size)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <button
              type="button"
              onClick={() => setShowQuickList(true)}
              className="w-full border border-dashed border-border rounded-xl py-3 text-sm text-muted-foreground flex items-center justify-center gap-2 hover:border-accent hover:text-accent transition-colors"
            >
              <Plus className="h-4 w-4" />
              Add a pair to trade
            </button>
            {fieldErrors.trade ? <p className="text-xs text-destructive">{fieldErrors.trade}</p> : null}
          </div>
        ) : null}

        {showTrade && selectedPair && (
          <div className="grid grid-cols-2 gap-3">
            {[selectedPair, listing].map((item, i) => (
              <div className="min-w-0 rounded-xl bg-card p-3" key={item.id}>
                <span className="gm-kicker">{i ? 'You get' : 'You give'}</span>
                {item.imageUrl && (
                  <img className="w-full aspect-square object-contain" alt="" src={item.imageUrl} />
                )}
                <strong>{item.model || item.title}</strong>
                <p className="text-sm">
                  {formatMarketShoeSizeDual(item.size)} · {item.conditionLabel}
                </p>
                {!i && showCash && !validation.amount && (
                  <strong>+ {dollars(Math.round(Number(amount) * 100))}</strong>
                )}
              </div>
            ))}
          </div>
        )}
        <QuickTradeListingSheet
          open={showQuickList}
          onClose={() => setShowQuickList(false)}
          onComplete={(listing) => {
            setMyTradeListings((prev) => [listing, ...prev.filter((l) => l.id !== listing.id)]);
            setTradeListingId(listing.id);
          }}
        />

        <div>
          <p className="text-sm text-muted-foreground mb-2">{safetyTip}</p>
          <Label htmlFor="offer-message">Add a note (optional)</Label>
          <textarea
            id="offer-message"
            className="w-full min-h-[88px] mt-1 rounded-md border border-input bg-background px-3 py-2 text-sm resize-none"
            value={message}
            maxLength={listing.sizes?.length ? 175 : 200}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="Optional message"
          />
          <p className="text-xs text-muted-foreground mt-1 text-right">
            {message.length}/{listing.sizes?.length ? 175 : 200}
          </p>
        </div>

        <div className="rounded-xl p-3 bg-card text-sm space-y-1" aria-live="polite">
          {showCash && (
            <p>
              {nonbindingOfferNotice}
            </p>
          )}
          {showTrade && (
            <>
              <p>
                Your trade fee {dollars(estimate.fee)} · Seller’s trade fee $4.99
                {showCash && !validation.amount
                  ? ' · Seller fee on cash ' +
                    dollars(calcMarketFees(Math.round(Number(amount) * 100)).feeCents)
                  : ''}
              </p>
              <p>Buy your own postage separately.</p>
            </>
          )}
          {!showCash && (
            <p className="font-bold text-lg">You pay {dollars(estimate.total)}</p>
          )}
          {!showCash && <p>Pay only if accepted. Offer expires in 24 hours.</p>}
          <a
            className="text-accent underline"
            href="/market/help?topic=fees#fees"
            target="_blank"
            rel="noreferrer"
          >
            Fees and policies
          </a>
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <div className="sticky bottom-0 z-10 py-2 bg-black">
          <Button
            className="w-full min-h-[48px] bg-accent text-accent-foreground font-semibold rounded-full hover:bg-accent/90"
            onClick={submit}
            disabled={!canSubmit}
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Sending…
              </>
            ) : showTrade ? (
              'Send Offer'
            ) : (
              'Send Offer'
            )}
          </Button>
        </div>
      </div>{' '}
    </div>
  );
}
