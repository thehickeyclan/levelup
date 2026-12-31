'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { payable, zonedDeadline, pendingPayoutStatus } from '@/apps/mobile/lib/market-order-presentation';
import { BackLink } from '@/components/back-link';
import { MessageThread } from '@/components/guild/message-thread';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  canShip,
  handoffGuide,
  labelGuide,
  pirateShipUrl,
  trackingId,
  SHIPPING_CARRIERS,
  type MarketShippingCarrier,
} from '@/lib/market/shipping';

type OrderDetail = {
  trade_id?: string | null;
  fee_trade?: string | null;
  deadline?: string | null;
  size_us?: number | null;
  id: string;
  order_ref: string;
  status: string;
  status_label: string;
  amount_cents: number;
  shipping_cents: number;
  listing_id: string;
  listing_title: string;
  listing_image: string | null;
  role: 'buyer' | 'seller';
  shipping_carrier: MarketShippingCarrier;
  tracking_number: string | null;
  tracking_url: string | null;
  shipping_address_formatted: string | null;
  label_image_url: string | null;
  can_add_tracking: boolean;
  can_mark_received: boolean;
  can_review_counterparty: boolean;
  thread_id: string | null;
  viewer_id: string | null;
  shipped_at: string | null;
  payout_cents: number | null;
  payout_paid_at: string | null;
  payout_method: string | null;
  payout_status: 'paid' | 'ready' | 'pending' | 'na' | null;
};

function payoutStatusLine(order: OrderDetail): string {
  if (order.status === 'pending_payment') return pendingPayoutStatus();
  if (order.payout_status === 'paid') {
    const when = order.payout_paid_at
      ? new Date(order.payout_paid_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
      : '';
    const method =
      order.payout_method && order.payout_method !== 'other' ? ` via ${order.payout_method}` : '';
    return `Sent${method}${when ? ` · ${when}` : ''}`;
  }
  if (order.payout_status === 'ready')
    return 'Delivery confirmed. Guild checks payment, trade receipts and open issues before payout.';
  if (order.payout_status === 'na') return 'No payout — this order was cancelled or refunded.';
  return 'Waiting for delivery confirmation. If the buyer is unresponsive, contact info@wrestlingguild.com with the order number.';
}

type LabelScan = {
  tracking_number: string;
  carrier: MarketShippingCarrier;
  confidence: string;
};

export default function MarketOrderDetailPage() {
  const params = useParams();
  const orderId = params.id as string;
  // Late scan results and tracking drafts belong only to the order that started them.
  return <OrderDetails key={orderId} orderId={orderId} />;
}

function OrderDetails({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [carrier, setCarrier] = useState<MarketShippingCarrier | ''>('');
  const [tracking, setTracking] = useState('');
  const [scanning, setScanning] = useState(false);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [receiving, setReceiving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scanNote, setScanNote] = useState<string | null>(null);
  const [disputeThreadId, setDisputeThreadId] = useState<string | null>(null);
  const [openingDispute, setOpeningDispute] = useState(false);
  const [disputeDetails, setDisputeDetails] = useState('');

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/market/orders/${orderId}`);
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Could not load order');
      if (!d.order) throw new Error('Order not found');
      setOrder(d.order);
      setTracking(d.order.tracking_number ?? '');
      setCarrier(d.order.tracking_number ? d.order.shipping_carrier : '');
      setScanNote(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load order');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [orderId]);

  const [checking, setChecking] = useState(false);
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const timer = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (order?.status !== 'pending_payment' || new URLSearchParams(location.search).get('return') !== '1')
      return;
    const controller = new AbortController();
    setChecking(true);
    let checks = 0;
    let timer: ReturnType<typeof setTimeout>;
    async function check() {
      try {
        const res = await fetch('/api/market/orders/' + orderId, { signal: controller.signal });
        const data = res.ok ? await res.json() : null;
        if (data?.order && !controller.signal.aborted) setOrder(data.order);
      } catch {
        /* The manual refresh button remains available. */
      }
      if (controller.signal.aborted) return;
      if (++checks < 6) timer = setTimeout(check, 2500);
      else setChecking(false);
    }
    timer = setTimeout(check, 1500);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [orderId, order?.status]);
  const onLabelPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCarrier('');
    setTracking('');
    setScanning(true);
    setError(null);
    setScanNote(null);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`/api/market/orders/${orderId}/shipping/scan`, {
        method: 'POST',
        body: fd,
      });
      const data = await res.json();
      if (res.ok && data.scan) {
        const s = data.scan as LabelScan;
        setTracking(s.tracking_number);
        setCarrier(s.carrier === 'other' || s.confidence === 'low' ? '' : s.carrier);
        setScanNote('Check the carrier and number against your label before sending.');
      } else {
        setScanNote(data.error || 'Could not read the label. Enter tracking below.');
      }
    } catch {
      setScanNote('Could not scan this photo. Enter tracking below.');
    } finally {
      setScanning(false);
      e.target.value = '';
    }
  };

  const confirmShip = async () => {
    if (!order || !canShip(order) || scanning || confirming || !carrier || !trackingId(tracking)) return;
    setConfirming(true);
    setScanNote(null);
    setError(null);
    try {
      const res = await fetch(`/api/market/orders/${orderId}/shipping/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tracking_number: tracking, carrier }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      await load();
    } catch (e) {
      setScanNote(e instanceof Error ? e.message : 'Could not send tracking.');
    } finally {
      setConfirming(false);
    }
  };

  const markReceived = async () => {
    setReceiving(true);
    setError(null);
    try {
      const res = await fetch(`/api/market/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'received' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      setOrder(data.order);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed');
    } finally {
      setReceiving(false);
    }
  };

  const openDispute = async () => {
    const details = disputeDetails.trim();
    if (!details) {
      setError('Add a short note so Guild staff know what happened.');
      return;
    }
    setOpeningDispute(true);
    setError(null);
    try {
      const res = await fetch(`/api/market/orders/${orderId}/dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ details }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not open dispute');
      setDisputeThreadId(data.threadId);
      void load();
      setDisputeDetails('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not open dispute');
    } finally {
      setOpeningDispute(false);
    }
  };

  if (loading && !order) {
    return (
      <div className="px-4 py-8">
        <BackLink fallbackHref="/market/orders" label="Back" />
        <p className="mt-4 text-muted-foreground">Loading…</p>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="px-4 py-8 max-w-lg mx-auto space-y-4">
        <BackLink fallbackHref="/market/orders" label="Back" />
        <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4">
          <p className="text-sm font-medium text-destructive">Could not load this order.</p>
          <p className="text-sm text-muted-foreground mt-1">{error || 'Try again in a moment.'}</p>
        </div>
        <Button variant="outline" onClick={() => void load()}>
          Retry
        </Button>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-24 px-4 pt-6 max-w-lg mx-auto space-y-6">
      <BackLink fallbackHref="/market/orders" label="Back to orders" />

      <div className="rounded-2xl border border-border bg-card p-4 flex flex-wrap items-center gap-4">
        {order.listing_image && <img src={order.listing_image} alt="" className="w-24 h-24 rounded-xl object-contain bg-muted shrink-0" />}
        <div className="min-w-0 flex-1 basis-32">
          <p className="break-all text-xs text-muted-foreground">{order.order_ref}</p>
          <h1 className="text-2xl font-semibold break-words mt-1">{order.listing_title}</h1>
          {order.size_us != null && <p className="text-sm text-muted-foreground">US men’s size {order.size_us}</p>}
          <p className="text-sm font-semibold text-foreground mt-1">{order.status_label}</p>
        </div>
      </div>
      <section className="market-panel space-y-2">
        <p className="flex flex-wrap justify-between gap-2">Item <span>${(order.amount_cents / 100).toFixed(2)}</span></p>
        <p className="flex flex-wrap justify-between gap-2">Buyer-paid shipping <span>${(order.shipping_cents / 100).toFixed(2)}</span></p>
        <p className="flex flex-wrap justify-between gap-2 border-t border-border pt-3 font-semibold">Order total <span>${((order.amount_cents + order.shipping_cents) / 100).toFixed(2)}</span></p>
        {order.shipping_cents === 0 && <p className="text-sm text-muted-foreground">No separate postage was collected under the original terms.</p>}
      </section>
      {order.status === 'pending_payment' && (
        <section className="market-panel">
          <p role="status">
            {checking
              ? 'Checking your payment with Stripe…'
              : order.role === 'seller'
                ? 'Wait for payment before shipping.'
                : order.fee_trade
                  ? 'Both trade fees come first.'
                  : 'Review the total and pay securely with Stripe.'}
          </p>
          {order.deadline && <p>{payable(order.deadline, now) ? 'Pay by ' + zonedDeadline(order.deadline) : 'Payment window ended. Refresh to check the latest status.'}</p>}
          {checking ? null : order.fee_trade ? (
            <Link className="market-action" href={'/market/trade/' + order.fee_trade}>
              View trade
            </Link>
          ) : (
            order.role === 'buyer' && payable(order.deadline, now) && (
              <Link
                className="market-action"
                href={'/market/listing/' + order.listing_id + '/checkout?order=' + orderId}
              >
                Complete purchase
              </Link>
            )
          )}
          <button onClick={() => void load()}>Refresh status</button>
        </section>
      )}
      {order.trade_id && order.status !== 'pending_payment' && (
        <Link className="market-action" href={'/market/trade/' + order.trade_id}>
          View trade and both shipments →
        </Link>
      )}
      {order.status === 'disputed' && (
        <p role="status">Dispute open. Check with Guild support before shipping or arranging a payout.</p>
      )}
      {order.status !== 'disputed' &&
      order.role === 'seller' &&
      order.payout_cents != null &&
      order.payout_status !== 'na' ? (
        <div className="rounded-lg border border-border p-4 space-y-1">
          <p className="text-sm font-medium">Payout before label cost: ${(order.payout_cents / 100).toFixed(2)}</p>
          {order.payout_status !== 'paid' && (
            <p className="text-sm">
              Item proceeds: ${((order.payout_cents - order.shipping_cents) / 100).toFixed(2)}. Buyer-paid postage: ${(order.shipping_cents / 100).toFixed(2)}. You buy the label; actual net is payout minus label cost.
            </p>
          )}
          <p className="text-sm text-muted-foreground">{payoutStatusLine(order)}</p>
        </div>
      ) : null}

      {order.role === 'seller' && order.shipping_address_formatted ? (
        <div className="rounded-lg border border-border p-4 space-y-2">
          <p className="text-sm font-medium">Ship to</p>
          <p className="text-sm whitespace-pre-line break-words text-muted-foreground">
            {order.shipping_address_formatted}
          </p>
        </div>
      ) : null}

      {order.tracking_number ? (
        <div className="rounded-lg border border-border p-4 space-y-2">
          <p className="text-sm font-medium">Tracking</p>
          <p className="break-all text-sm font-mono">{order.tracking_number}</p>
          {order.tracking_url ? (
            <a
              href={order.tracking_url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm text-accent underline"
            >
              Track package
            </a>
          ) : null}
        </div>
      ) : null}

      {canShip(order) ? (
        <section
          aria-label="Ship on your own"
          className="rounded-lg border border-border bg-card/60 p-4 space-y-4"
        >
          <div>
            <h2 className="font-semibold">Ship on your own</h2>
            <p className="mt-1 text-sm">{labelGuide}</p>
            <a
              href={pirateShipUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center font-medium text-accent underline"
            >
              Open Pirate Ship ↗
            </a>
            <p className="text-sm text-muted-foreground">
              Ask a parent for help. Keep addresses out of chat.
            </p>
          </div>
          <details>
            <summary className="min-h-11 py-2 cursor-pointer text-sm font-medium">
              Scan a tracking photo
            </summary>
            <p className="mb-2 text-sm text-muted-foreground">
              Crop to the tracking number before uploading for AI scanning. Leave out names and addresses.
            </p>
            <Input
              aria-label="Tracking photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={onLabelPhoto}
              disabled={scanning || confirming}
              className="min-h-11 min-w-0"
            />
          </details>
          <div>
            <Label htmlFor="carrier">Carrier on the label</Label>
            <select
              id="carrier"
              disabled={scanning || confirming}
              className="w-full mt-1 min-h-11 rounded-md border border-input bg-background px-3 py-2 text-base"
              value={carrier}
              onChange={(e) => setCarrier(e.target.value as MarketShippingCarrier)}
            >
              <option value="" disabled>
                Choose carrier
              </option>
              {SHIPPING_CARRIERS.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="tracking">Tracking number</Label>
            <Input
              id="tracking"
              value={tracking}
              disabled={scanning || confirming}
              onChange={(e) => setTracking(e.target.value)}
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder="Type or paste the number"
              className="mt-1 min-h-11 font-mono text-base"
            />
            {tracking && !trackingId(tracking) && (
              <p className="mt-1 text-sm">Enter the number from the label without a link.</p>
            )}
          </div>
          <p role="status" className="text-sm">
            {scanning ? 'Reading photo…' : scanNote}
          </p>
          <p className="text-sm text-muted-foreground">{handoffGuide}</p>
          <Button
            className="min-h-12 w-full bg-accent text-accent-foreground font-semibold"
            onClick={confirmShip}
            disabled={confirming || scanning || !carrier || !trackingId(tracking)}
          >
            {confirming ? 'Saving…' : 'Mark shipped & send tracking'}
          </Button>
        </section>
      ) : null}

      {order.can_mark_received ? (
        <Button
          className="w-full bg-accent text-accent-foreground font-semibold"
          onClick={markReceived}
          disabled={receiving}
        >
          {receiving ? 'Saving…' : 'I received my shoes'}
        </Button>
      ) : null}

      {order.can_review_counterparty ? (
        <Button asChild variant="outline" className="w-full">
          <Link href={`/market/orders/${orderId}/review`}>
            {order.role === 'seller' ? 'Rate buyer' : 'Rate seller'}
          </Link>
        </Button>
      ) : null}

      <nav className="flex gap-4 flex-wrap text-sm text-accent" aria-label="Order help">
        {['shipping', 'disputes', 'payouts'].map((topic) => (
          <Link key={topic} className="capitalize py-3" href={'/market/help?topic=' + topic + '#' + topic}>
            {topic} ›
          </Link>
        ))}
      </nav>
      {order.thread_id && order.viewer_id ? (
        <div className="space-y-2">
          <h3 className="text-sm font-medium text-muted-foreground">Order messages</h3>
          <MessageThread
            threadId={order.thread_id}
            currentUserId={order.viewer_id}
            placeholder="Ask about delivery. Keep addresses out of chat."
            maxHeight="320px"
            showSenderName
          />
        </div>
      ) : null}

      {['paid', 'shipped', 'delivered', 'completed', 'disputed'].includes(order.status) && (
        <details className="market-panel">
          <summary>Problem with this order?</summary>
          <p className="text-xs text-muted-foreground">
            Describe the issue for Guild staff. Keep personal information out of messages.
          </p>
          <textarea
            value={disputeDetails}
            onChange={(e) => setDisputeDetails(e.target.value)}
            className="min-h-24 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
            placeholder="What happened? Missing shipment, wrong item, condition issue…"
          />
          <Button variant="outline" onClick={() => void openDispute()} disabled={openingDispute}>
            {openingDispute ? 'Opening…' : 'Open a dispute'}
          </Button>
          {disputeThreadId && order.viewer_id ? (
            <MessageThread
              threadId={disputeThreadId}
              currentUserId={order.viewer_id}
              placeholder="Add details about this dispute…"
              maxHeight="320px"
              showSenderName
            />
          ) : null}
        </details>
      )}

      <Link
        href={`/market/listing/${order.listing_id}`}
        className="text-sm text-accent hover:underline block"
      >
        View listing
      </Link>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}
    </div>
  );
}
