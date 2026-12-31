'use client';

import { useState } from 'react';
import Link from 'next/link';
import { BackLink } from '@/components/back-link';
import { formatMarketShoeSizeDual } from '@/lib/market/listing-sizes';
import { listingConditionDisplay } from '@/lib/market/wear-state';
export type CheckoutSummary = {
  listingId: string;
  orderId: string | null;
  title: string;
  brand: string;
  model: string;
  size: number;
  selectedSizeUs: number | null;
  condition: string;
  wearState: string | null;
  sellerName: string;
  imageUrl: string | null;
  amountCents: number;
  shippingCents: number;
};

export function ListingCheckoutClient({ summary }: { summary: CheckoutSummary }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const total = summary.amountCents + summary.shippingCents;
  const pay = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/market/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          listingId: summary.listingId,
          orderId: summary.orderId,
          sizeUs: summary.selectedSizeUs,
          totalCents: total,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.checkoutUrl) throw new Error(data.error || 'Check Orders before trying again.');
      window.location.assign(data.checkoutUrl);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again from Orders.');
      setBusy(false);
    }
  };
  const money = (v: number) => '$' + (v / 100).toFixed(2);
  return (
    <main className="market-step">
      <BackLink fallbackHref={'/market/listing/' + summary.listingId} label="Back" />
      <h1>Review your order</h1>
      <div className="market-panel flex items-center gap-4">
        {summary.imageUrl && (
          <img className="w-24 h-24 object-contain rounded-xl" alt="" src={summary.imageUrl} />
        )}
        <div>
          <p className="text-accent font-semibold">{summary.brand}</p>
          <h2 className="font-bold text-xl">{summary.model || summary.title}</h2>
          <p>
            {formatMarketShoeSizeDual(summary.size)} ·{' '}
            {listingConditionDisplay(
              (summary.wearState || 'used') as 'used' | 'bnib' | 'new_no_box',
              summary.condition
            )}
          </p>
          <p className="text-muted-foreground text-sm">Sold by {summary.sellerName}</p>
        </div>
      </div>
      <div className="market-panel">
        <p className="flex justify-between">
          Pair <span>{money(summary.amountCents)}</span>
        </p>
        <p className="flex justify-between">
          Shipping <span>{money(summary.shippingCents)}</span>
        </p>
        <p className="flex justify-between border-t border-border pt-3 font-bold text-xl">
          Total <span>{money(total)}</span>
        </p>
      </div>
      {summary.shippingCents === 0 && <p role="status">No separate postage was collected on these original terms.</p>}
      <p>Enter your U.S. shipping address and payment details on Stripe. Under 18? Ask a parent to help.</p>
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      <button className="market-action w-full" disabled={busy} onClick={pay}>
        {busy ? 'Opening Stripe…' : 'Continue to Stripe · ' + money(total)}
      </button>
      <Link className="market-link" href="/market/orders">
        View my orders
      </Link>
    </main>
  );
}
