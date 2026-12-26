'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Check, ChevronDown, LockKeyhole } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Sheet } from './market-stories';
import {
  vaultChoices,
  vaultMode,
  vaultLabel,
  vaultPatch,
  verifyVaultSave,
  type VaultMode,
  type VaultPair,
  type VaultPatch,
} from '@/apps/mobile/lib/vault';

export function VaultChoices({
  value,
  select,
  disabled,
}: {
  value: VaultMode;
  select: (mode: VaultMode) => void;
  disabled?: boolean;
}) {
  return (
    <div className="gv-choices">
      {vaultChoices.map((choice) => (
        <button
          key={choice.id}
          type="button"
          aria-pressed={choice.id === value}
          disabled={disabled}
          onClick={() => select(choice.id)}
        >
          <strong>
            {choice.label}
            {choice.id === value && <Check size={17} />}
          </strong>
          <span>{choice.hint}</span>
        </button>
      ))}
    </div>
  );
}

export function ListingTypeQuickActions({
  listingId,
  pair,
  name,
  onUpdated,
  modeBlockedReason,
  activeTradeId,
}: {
  listingId: string;
  pair: VaultPair;
  name: string;
  onUpdated: (patch: VaultPatch) => void;
  modeBlockedReason?: string | null;
  activeTradeId?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mode, choose] = useState<VaultMode>(vaultMode(pair));
  const [offers, setOffers] = useState(false);
  const [trades, setTrades] = useState(false);
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = vaultLabel(pair);
  function show() {
    choose(vaultMode(pair));
    setOffers(pair.listing_type === 'sell' && pair.accepts_offers !== false);
    setTrades(Boolean(pair.open_to_trade));
    setPrice(pair.price_cents ? String(pair.price_cents / 100) : '');
    setError('');
    setOpen(true);
  }
  async function save() {
    if (busy || modeBlockedReason) return;
    setBusy(true);
    setError('');
    try {
      const patch = vaultPatch(mode, price, offers, trades, pair);
      const response = await fetch('/api/market/listings/' + listingId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this pair.');
      verifyVaultSave(result.listing, patch);
      onUpdated(patch);
      setOpen(false);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save. Try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="gv-status"
        type="button"
        onClick={show}
        aria-label={name + ' · ' + label + ' · Change status'}
      >
        {label}
        {modeBlockedReason ? <LockKeyhole size={14} /> : <ChevronDown size={17} />}
      </button>
      {open && (
        <Sheet
          label="Change status"
          close={() => {
            if (!busy) setOpen(false);
          }}
        >
          <div className="gv-panel">
            <p className="gm-kicker">{name}</p>
            <h2>How should it be listed?</h2>
            {modeBlockedReason ? (
              <>
                <p>{modeBlockedReason}</p>
                <Link
                  className="gv-primary"
                  href={
                    activeTradeId ? '/market/trade/' + activeTradeId : '/market/offers?listing=' + listingId
                  }
                >
                  {activeTradeId ? 'View trade' : 'Review activity'}
                </Link>
              </>
            ) : (
              <>
                <VaultChoices
                  value={mode}
                  disabled={busy}
                  select={(m) => {
                    choose(m);
                    setError('');
                  }}
                />
                {mode === 'sell' && (
                  <>
                    <label>
                      Price ($)
                      <input
                        className="gv-price"
                        inputMode="decimal"
                        value={price}
                        disabled={busy}
                        placeholder="75.00"
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={offers}
                        disabled={busy}
                        onChange={(e) => setOffers(e.target.checked)}
                      />{' '}
                      Allow lower offers
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={trades}
                        disabled={busy}
                        onChange={(e) => setTrades(e.target.checked)}
                      />{' '}
                      Also open to trades
                    </label>
                  </>
                )}
                <p>
                  {mode === 'vault'
                    ? 'Anyone can see this pair. No sales, trades or offers.'
                    : 'Anyone can see this pair on Guild Market.'}
                </p>
                {error && <p role="alert">{error}</p>}
                <button className="gv-primary" type="button" onClick={save} disabled={busy}>
                  {busy ? 'Saving…' : 'Save changes'}
                </button>
              </>
            )}
          </div>
        </Sheet>
      )}
    </>
  );
}
