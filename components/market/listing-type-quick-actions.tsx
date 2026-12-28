'use client';

import { earnings } from '@/apps/mobile/lib/market-guide';
import { saleCents, availabilityPatch, saleSettings } from '@/apps/mobile/lib/vault';
import { useEffect, useState } from 'react';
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
  pair: VaultPair & { status?: string; shipping_cents?: number | null };
  name: string;
  onUpdated: (patch: VaultPatch) => void;
  modeBlockedReason?: string | null;
  activeTradeId?: string | null;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [buy, setBuy] = useState(false);
  const [visible, setVisible] = useState(true);
  const [floor, setFloor] = useState<string>();
  useEffect(() => {
    if (!open || modeBlockedReason) return;
    let live = true;
    fetch('/api/market/listings/' + listingId + '/minimum')
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => {
        if (live && d.enabled) setFloor(d.cents ? String(d.cents / 100) : '');
      })
      .catch(() => {
        if (live) setError('Private minimum unavailable.');
      });
    return () => {
      live = false;
    };
  }, [listingId, open, modeBlockedReason]);
  const [offers, setOffers] = useState(false);
  const [trades, setTrades] = useState(false);
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const label = pair.status === 'archived' ? 'Hidden' : vaultLabel(pair);
  function show() {
    const initial = saleSettings(pair);
    setBuy(initial.buy);
    setTrades(initial.trade);
    setOffers(initial.cash);
    setVisible(pair.status !== 'archived');
    setFloor(undefined);
    setPrice(pair.price_cents ? String(pair.price_cents / 100) : '');
    setError('');
    setOpen(true);
  }
  async function save() {
    if (floor === undefined) return setError('Wait for your settings to load or reopen this pair.');
    if (busy || modeBlockedReason) return;
    setBusy(true);
    setError('');
    try {
      const { minimum, ...patch } = availabilityPatch(pair, buy, price, offers, trades, visible, floor);
      const response = await fetch('/api/market/listings/' + listingId, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...patch, minimum }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || 'Could not save this pair.');
      verifyVaultSave(result.listing, patch);
      if (result.listing.status !== patch.status) throw Error('Check the visibility in My Vault.');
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
                <label className="min-h-11">
                  <input type="checkbox" checked={buy} onChange={(e) => setBuy(e.target.checked)} /> Buy Now
                </label>
                {buy && (
                  <>
                    <label>
                      Asking price ($)
                      <input
                        className="gv-price"
                        inputMode="decimal"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </label>
                    {saleCents(price) && (
                      <p>
                        {earnings(
                          saleCents(price)!,
                          pair.shipping_cents ?? (pair.listing_type === 'sell' ? 0 : 1000),
                        )}
                      </p>
                    )}
                  </>
                )}
                <label className="min-h-11">
                  <input type="checkbox" checked={offers} onChange={(e) => setOffers(e.target.checked)} />{' '}
                  Accept cash offers
                </label>
                {offers && floor !== undefined && (
                  <label>
                    Private minimum ($) · optional
                    <input
                      className="gv-price"
                      inputMode="decimal"
                      value={floor}
                      onChange={(e) => setFloor(e.target.value)}
                    />
                  </label>
                )}
                <label className="min-h-11">
                  <input type="checkbox" checked={trades} onChange={(e) => setTrades(e.target.checked)} />{' '}
                  Accept trades
                </label>
                <label className="min-h-11">
                  <input type="checkbox" checked={visible} onChange={(e) => setVisible(e.target.checked)} />{' '}
                  Public on Guild Market
                </label>
                {!visible && <p>Hidden from Market. Previously shared photo links can still work.</p>}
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
