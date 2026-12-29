'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { opposite, reasons, swapLabel, type Delivery, type Side } from '@/apps/mobile/lib/swap';
import { trackingUrl } from '@/apps/mobile/lib/market-shipping';
export function Swap({
  trade: t,
}: {
  trade: { id: string; status: string; fulfillment: Delivery; viewer_side: Side; revision: number };
}) {
  const router = useRouter(),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [action, choose] = useState('');
  const d = t.fulfillment,
    sent = d[t.viewer_side],
    incoming = d[opposite(t.viewer_side)];
  async function save(fields: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/market/trade/' + t.id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...fields, revision: t.revision }),
      });
      if (!res.ok) throw Error((await res.json()).error);
      choose('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Try again.');
    } finally {
      setBusy(false);
      router.refresh();
    }
  }
  const btn = 'min-h-11 rounded-xl px-4 bg-accent text-accent-foreground font-semibold';
  return (
    <section className="space-y-3 rounded-2xl border p-4 text-sm">
      <h2 className="text-lg font-semibold">{swapLabel(t.status, d)}</h2>
      {[sent, incoming].map((leg, i) => (
        <div key={i} className="break-all">
          <b>{i ? 'Coming to you' : 'Your shipment'}</b>
          <br />
          {leg ? (
            <a
              className="text-accent underline"
              rel="noreferrer"
              target="_blank"
              href={trackingUrl(leg.carrier, leg.tracking) ?? undefined}
            >
              {leg.carrier.toUpperCase()} · {leg.tracking}
            </a>
          ) : (
            'Awaiting tracking'
          )}
          {leg?.received ? ' · Received' : ''}
        </div>
      ))}
      {t.status === 'shipping' && (
        <>
          <p>
            Check the carrier link for scans. Wait for confirmed shipping details. Keep addresses out of chat.
            Have a parent help if you’re a minor.
          </p>
          {!sent && (
            <form
              className="grid gap-2 sm:grid-cols-[auto_minmax(0,1fr)_auto]"
              onSubmit={(e) => {
                e.preventDefault();
                void save({ action: 'track', ...Object.fromEntries(new FormData(e.currentTarget)) });
              }}
            >
              <select
                className="min-h-11 rounded-lg border bg-background px-2 text-base"
                name="carrier"
                aria-label="Carrier"
              >
                <option>USPS</option>
                <option>UPS</option>
                <option>FedEx</option>
              </select>
              <input
                className="min-w-0 flex-1 rounded-lg border bg-background p-3 text-base"
                name="tracking"
                placeholder="Tracking number"
                aria-label="Tracking number"
                required
              />
              <button className={btn} disabled={busy}>
                Add tracking
              </button>
            </form>
          )}
          {incoming && !incoming.received && (
            <button
              className={btn}
              disabled={busy}
              onClick={() => (action === 'received' ? void save({ action }) : choose('received'))}
            >
              {action === 'received' ? 'Confirm the pair arrived as described' : 'I received my pair'}
            </button>
          )}
          <details>
            <summary className="cursor-pointer py-3">Report a problem</summary>
            {reasons.map((reason) => (
              <button
                className="block min-h-11 underline"
                key={reason}
                disabled={busy}
                onClick={() => (action === reason ? void save({ action: 'issue', reason }) : choose(reason))}
              >
                {action === reason ? 'Confirm and pause trade · ' : ''}
                {reason}
              </button>
            ))}
          </details>
        </>
      )}
      {(t.status === 'disputed' || t.status === 'shipping' || !d.initiator?.received || !d.receiver?.received) && (
        <a className="underline" href={'mailto:info@wrestlingguild.com?subject=Trade%20' + t.id}>
          Contact Guild support
        </a>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
