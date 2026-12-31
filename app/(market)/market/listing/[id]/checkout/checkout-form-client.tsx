'use client';

import { zonedDeadline, payable, checkoutPaymentGuidance } from '@/apps/mobile/lib/market-order-presentation';
import { useState, useEffect } from 'react';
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
  deadline?: string | null;
};

export function ListingCheckoutClient({ summary }: { summary: CheckoutSummary }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  const expired = !!summary.orderId && !payable(summary.deadline, now);
  const total = summary.amountCents + summary.shippingCents;
  const pay = async () => {
    if (busy || (summary.orderId && !payable(summary.deadline, Date.now()))) return;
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
      <div className="market-panel flex flex-wrap items-center gap-3">
        {summary.imageUrl && (
          <img className="w-24 h-24 object-contain rounded-xl" alt="" src={summary.imageUrl} />
        )}
        <div className="min-w-0 flex-1 basis-32">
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
        <p className="flex flex-wrap justify-between gap-2">
          Pair <span>{money(summary.amountCents)}</span>
        </p>
        <p className="flex flex-wrap justify-between gap-2">
          Shipping <span>{money(summary.shippingCents)}</span>
        </p>
        <p className="flex flex-wrap justify-between gap-2 border-t border-border pt-3 font-bold text-xl">
          Total <span>{money(total)}</span>
        </p>
      </div>
      {summary.shippingCents === 0 && <p role="status">No separate postage is due under this order's original terms.</p>}
      {!expired && <p>{checkoutPaymentGuidance(expired)}</p>}
      {error && (
        <p role="alert" className="text-destructive">
          {error}
        </p>
      )}
      {summary.orderId && <p role="status">{expired ? 'Payment window ended. Check Orders for the latest status.' : 'Pay by ' + zonedDeadline(summary.deadline)}</p>}
      {!expired && <button className="market-action w-full" disabled={busy} onClick={pay}>
        {busy ? 'Opening Stripe…' : 'Continue to Stripe · ' + money(total)}
      </button>}
      <Link className="market-link" href="/market/orders">
        View my orders
      </Link>
    </main>
  );
}
