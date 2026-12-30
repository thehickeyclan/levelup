'use client';

import { useState } from 'react';
import { SELLER_NOTES_HINT } from '@/apps/mobile/lib/listing-presentation';

export function PairDescription({id, text, original, editable, legacy = false}: {
  id: string; text: string; original: string; editable: boolean; legacy?: boolean;
}) {
  const [saved, setSaved] = useState<string | null>(null);
  const [draft, setDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const display = saved === null ? text : saved;
  if (!editable && !display) return null;
  if (legacy && editable) return <section>
    <h2 className="text-lg font-semibold">Seller notes</h2>
    <p className="text-sm text-muted-foreground">Original description needs review. It is not shown as seller notes.</p>
    <details className="mt-2"><summary>Review original privately</summary><p className="whitespace-pre-wrap break-words">{original}</p><label className="block mt-3">Draft your own notes (not saved)<textarea className="block w-full rounded-xl border border-border bg-card p-3" maxLength={2000} value={draft ?? ''} onChange={e=>setDraft(e.target.value)}/></label><p className="text-sm text-muted-foreground">Saving requires preserving the original separately.</p></details>
  </section>;

  async function save() {
    if (busy || draft === null) return;
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/market/listings/' + id, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seller_notes: draft }),
      });
      const result = await response.json();
      if (!response.ok || result.listing?.id !== id) throw new Error(result.error || 'Could not save description.');
      setSaved(result.listing.description ?? '');
      setDraft(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save description.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="pair-description">
      <div className="flex items-center justify-between gap-2">
        <h2 id="pair-description" className="text-lg font-semibold">Seller notes</h2>
        {editable && draft === null && (
          <button type="button" className="min-h-11 text-sm text-accent" onClick={() => setDraft(saved ?? original)}>
            {display ? 'Edit notes' : 'Add notes'}
          </button>
        )}
      </div>
      {editable && draft !== null ? (
        <div className="space-y-3">
          <label htmlFor="pair-notes" className="text-sm text-neutral-300">{SELLER_NOTES_HINT}</label>
          <textarea id="pair-notes" rows={5} autoFocus disabled={busy} value={draft}
            onChange={e => setDraft(e.target.value)}
            className="w-full rounded-xl border border-border bg-card p-3 text-base" />
          {error && <p role="alert">{error}</p>}
          <div className="flex gap-3">
            <button type="button" disabled={busy} onClick={save} className="min-h-11 rounded-xl bg-accent px-4 font-semibold text-black">
              {busy ? 'Saving…' : 'Save notes'}
            </button>
            <button type="button" disabled={busy} onClick={() => { setDraft(null); setError(''); }}>Cancel</button>
          </div>
        </div>
      ) : (
        <>
          <p className="mt-1 whitespace-pre-line break-words text-[15px] leading-relaxed text-neutral-200">{display}</p>
          {editable && saved !== null && <p role="status" className="text-sm text-accent">Notes saved</p>}
        </>
      )}
    </section>
  );
}
