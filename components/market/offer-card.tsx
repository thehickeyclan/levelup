'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import { negotiation, quote, type Deal } from '@/apps/mobile/lib/negotiation';
import { saleCents } from '@/apps/mobile/lib/vault';
import { dollars } from '@/apps/mobile/lib/market-stories';
export function OfferCard({ deal: d, refresh }: { deal: Deal; refresh: () => Promise<void> }) {
  const [busy, setBusy] = useState(false),
    [price, setPrice] = useState<string | null>(null),
    [error, setError] = useState('');
  const { title, turn, subtitle } = negotiation(d);
  useEffect(() => {
    setPrice(null);
  }, [d.version]);
  useEffect(() => {
    if (d.status !== 'pending') return;
    const reload = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', reload);
    const timer = setInterval(reload, 30000);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', reload);
    };
  }, [d.status, refresh]);
  const amount = saleCents(price || '');
  async function respond(action: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/market/offers/' + d.id + '/respond', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, amount, version: d.version }),
      });
      const result = await res.json();
      if (!res.ok) throw Error(result.error || 'Refresh to review this offer.');
      setPrice(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Check Messages for the latest terms.');
    } finally {
      await refresh();
      setBusy(false);
    }
  }
  const next = d.swap ? '/market/trade/' + d.swap : d.order ? '/market/orders/' + d.order : null;
  return (
    <section
      className="border-b border-border p-3 text-sm space-y-2 max-h-[45dvh] overflow-auto"
      aria-label="Private offer"
    >
      <h3 className="font-bold text-lg text-accent">{title}</h3>
      <p>
        {d.shoe}
        {d.ask ? ' · Asking ' + dollars(d.ask) : ''}
      </p>
      {d.trade && <p>In exchange for {d.trade}</p>}
      {d.note && <p className="break-words">{d.note}</p>}
      <p className="text-muted-foreground">{subtitle}</p>
      {d.history.length > 0 && (
        <details>
          <summary className="cursor-pointer py-2">Offer history</summary>
          {d.history.map((h, i) => (
            <p key={i}>
              {h.seller ? 'Seller' : 'Buyer'} · {d.trade ? 'Pair ' : ''}
              {h.amount ? dollars(h.amount) : 'only'}
            </p>
          ))}
        </details>
      )}
      {turn && (
        <>
          <p>
            {quote(d, price === null ? d.amount : (amount ?? 0))}{' '}
            <Link className="underline" href="/market/help?topic=fees#fees" target="_blank">
              Fees
            </Link>
          </p>
          <fieldset
            disabled={busy}
            className="flex gap-2 flex-wrap [&_button]:min-h-11 [&_button]:rounded-xl [&_button]:px-3 [&_button]:font-bold [&_button]:border"
          >
            {price === null ? (
              <>
                <button className="bg-accent text-black" onClick={() => respond('accept')}>
                  Accept
                </button>
                {d.counter && <button onClick={() => setPrice('')}>Counter</button>}
                <button onClick={() => respond('decline')}>Decline</button>
              </>
            ) : (
              <>
                <label className="w-full">
                  Buyer pays ($)
                  <input
                    autoFocus
                    inputMode="decimal"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="block p-3 rounded-xl bg-background w-full border"
                  />
                </label>
                <button
                  disabled={!amount || amount === d.amount}
                  className="bg-accent text-black disabled:opacity-60"
                  onClick={() => respond('counter')}
                >
                  Send counter
                </button>
                <button onClick={() => setPrice(null)}>Back</button>
              </>
            )}
          </fieldset>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {next && d.status === 'accepted' && (
        <Link className="text-accent inline-block py-3" href={next}>
          View {d.swap ? 'trade' : 'order'} ›
        </Link>
      )}
    </section>
  );
}
