'use client';
import { useState } from 'react';
import Link from 'next/link';

type Row = { id: string; handle: string; seller_id: string; state: string };
export function HandleReview({ frozen }: { frozen: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, message] = useState('');
  const [term, search] = useState('');
  async function load(command?: { id: string; action: string }) {
    if (busy) return;
    if (frozen && !term.trim()) {
      setRows([]);
      message('Enter an exact published handle.');
      return;
    }
    setBusy(true);
    message('');
    const path = '/api/admin/market/handles';
    try {
      if (command) {
        const r = await fetch(path, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(command),
        });
        if (!r.ok) {
          message((await r.json()).error);
          return;
        }
      }
      const res = await fetch(path + '?handle=' + encodeURIComponent(term), { cache: 'no-store' });
      if (!res.ok) throw Error();
      const body = await res.json();
      setRows(body.rows);
      message(body.rows.length ? '' : term ? 'No matching handle.' : 'No requests waiting.');
    } catch {
      message('Could not refresh. Check again before reviewing.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="rounded-xl border p-4"
      onToggle={(e) => {
        if (e.currentTarget.open && !frozen) void load();
      }}
    >
      <summary className="cursor-pointer font-semibold">Storefront handle review</summary>
      <p className="my-3 text-sm">
        Check the storefront first. Reject impersonation, personal information, misleading claims, brand
        or team names and offensive or suggestive language. Removing a published name disables its link
        permanently.
      </p>
      {frozen && <p>Requests paused. Only published links can be removed.</p>}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void load();
        }}
      >
        <input
          className="min-w-0 flex-1 rounded border bg-background px-3"
          aria-label="Exact handle"
          placeholder={frozen ? 'Exact published handle' : 'Exact handle or leave blank for queue'}
          value={term}
          onChange={(e) => search(e.target.value)}
        />
        <button disabled={busy} className="min-h-11 px-2">
          Check
        </button>
      </form>
      <p role="status">{busy ? 'Working…' : notice}</p>
      {rows.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-3 border-b py-2">
          <Link
            target="_blank"
            rel="noopener"
            className="break-all underline"
            href={'/market/seller/' + r.seller_id}
          >
            @{r.handle} · {r.state}
          </Link>
          {(r.state === 'pending' ? ['approve', 'decline'] : ['block']).map((action) => (
            <button
              className="min-h-11 px-2 capitalize"
              key={action}
              disabled={busy}
              onClick={() => {
                if (confirm(action + ' @' + r.handle + '?')) void load({ action, id: r.id });
              }}
            >
              {action}
            </button>
          ))}
        </div>
      ))}
    </details>
  );
}
