'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { MoreHorizontal, Plus, Share2, Camera, ArrowUpRight } from 'lucide-react';
import { MarketSubNav } from '@/components/market/market-sub-nav';
import { ListingTypeQuickActions } from '@/components/market/listing-type-quick-actions';
import { VaultShare } from '@/components/market/vault-share';
import { PostSheet, Sheet } from '@/components/market/market-stories';
import { shoeName, sizeLabel } from '@/apps/mobile/lib/market-stories';
import { pairPath, vaultMode, type VaultPatch } from '@/apps/mobile/lib/vault';
import type { MyListingRow, fetchMyListings } from '@/lib/market/my-listings-data';

type Groups = Awaited<ReturnType<typeof fetchMyListings>>;
const filters = [
  ['all', 'All'],
  ['sell', 'For sale'],
  ['trade', 'Trades'],
  ['offers', 'Open to offers'],
  ['vault', 'Vault'],
  ['drafts', 'Drafts'],
  ['soldTraded', 'Sold & traded'],
  ['archived', 'Private'],
] as const;
type Filter = (typeof filters)[number][0];

export function MyListingsClient({
  groups: initialGroups,
  pendingOffers,
  browsePairCount,
}: {
  groups: Groups;
  pendingOffers: number;
  browsePairCount: number;
}) {
  const router = useRouter();
  const [groups, setGroups] = useState(initialGroups);
  useEffect(() => setGroups(initialGroups), [initialGroups]);
  const [filter, setFilter] = useState<Filter>('all');
  const [sheet, setSheet] = useState<'add' | 'manage' | 'share' | 'delete' | 'archive' | null>(null);
  const [selected, setSelected] = useState<MyListingRow>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const close = () => {
    if (!busy) {
      setSheet(null);
      setError('');
    }
  };
  function list(key: Filter) {
    if (key === 'all') return groups.pairs;
    if (key === 'drafts' || key === 'soldTraded' || key === 'archived') return groups[key];
    return groups.pairs.filter((p) => p.status === 'active' && vaultMode(p) === key);
  }
  const rows = list(filter);
  function updated(p: MyListingRow, patch: VaultPatch) {
    setGroups((g) => ({
      ...g,
      pairs: [
        ...g.pairs.filter((row) => row.id !== p.id),
        ...(patch.status !== 'archived' ? [{ ...p, ...patch }] : []),
      ],
      archived: [
        ...g.archived.filter((row) => row.id !== p.id),
        ...(patch.status === 'archived' ? [{ ...p, ...patch }] : []),
      ],
    }));
    setFilter('all');
    setNotice(shoeName(p) + ' updated.');
  }
  async function remove(action: 'delete' | 'archive') {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const response = await fetch('/api/market/listings/' + selected.id, {
        method: action === 'archive' ? 'PATCH' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: action === 'archive' ? JSON.stringify({ status: 'archived' }) : undefined,
      });
      if (!response.ok) throw Error((await response.json()).error || 'Could not update this pair.');
      const keep = (row: MyListingRow) => row.id !== selected.id;
      setGroups((g) => ({
        pairs: g.pairs.filter(keep),
        soldTraded: g.soldTraded.filter(keep),
        drafts: g.drafts.filter(keep),
        archived:
          action === 'archive'
            ? [{ ...selected, status: 'archived', can_archive: false }, ...g.archived]
            : g.archived.filter(keep),
      }));
      setNotice(action === 'archive' ? 'Pair archived.' : 'Pair deleted.');
      setSheet(null);
      setFilter('all');
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="gm-store gv">
      <div className="gv-main">
        <div className="gv-head">
          <div>
            <p className="gm-kicker">Guild Market</p>
            <h1>My Vault</h1>
          </div>
          <button className="gv-primary" onClick={() => setSheet('add')}>
            <Plus size={19} /> Add pair
          </button>
        </div>
        <MarketSubNav
          pendingOffers={pendingOffers}
          browseCount={browsePairCount}
          myCollectionCount={groups.pairs.length}
        />
        <div className="flex flex-wrap gap-4 py-2 text-sm text-accent">
          <Link href="/market/collect">Private Vault &amp; Wanted</Link>
          <Link href="/market/collect?mode=scan">Scan a shoe</Link>
        </div>
        <div className="gv-strip" aria-label="Filter your pairs">
          {filters.map(([key, label]) => {
            const count = list(key).length;
            if (!count && key !== 'all' && key !== filter) return null;
            return (
              <button
                key={key}
                aria-pressed={key === filter}
                onClick={() => {
                  setFilter(key);
                  setNotice('');
                }}
              >
                {label} <span>{count}</span>
              </button>
            );
          })}
        </div>
        {notice && (
          <p role="status" className="gv-notice">
            {notice}
          </p>
        )}
        {rows.length ? (
          <>
            <p className="gv-hint">
              {filter === 'archived' || filter === 'drafts'
                ? 'Off the market.'
                : filter === 'soldTraded'
                  ? 'Past deals'
                  : 'Tap a status to change it. Active pairs are public.'}
            </p>
            <div className="gv-grid">
              {rows.map((p) => {
                const name = shoeName(p);
                const active = p.status === 'active';
                const edit = p.status === 'draft' || p.status === 'archived';
                return (
                  <article key={p.id}>
                    <div className="gv-photo">
                      <Link href={pairPath(p.id) + (edit ? '/edit' : '')} aria-label={'Open ' + name}>
                        {p.primary_image_url ? (
                          <img src={p.primary_image_url} loading="lazy" alt={name} />
                        ) : (
                          <Camera size={26} />
                        )}
                      </Link>
                      {active && (
                        <button
                          className="gv-round"
                          onClick={() => {
                            setSelected(p);
                            setSheet('share');
                          }}
                          aria-label={'Share ' + name}
                        >
                          <Share2 size={19} />
                        </button>
                      )}
                      {p.pending_offer_count > 0 && (
                        <Link className="gv-offer" href={'/market/offers?listing=' + p.id}>
                          {p.pending_offer_count} {p.pending_offer_count === 1 ? 'offer' : 'offers'}{' '}
                          <ArrowUpRight size={15} />
                        </Link>
                      )}
                    </div>
                    <div className="gv-info">
                      <div>
                        <h2>{name}</h2>
                        <p>
                          {sizeLabel(p)} · {p.condition_label}
                        </p>
                      </div>
                      {(active || edit) && (
                        <button
                          aria-label={'Manage ' + name}
                          onClick={() => {
                            setSelected(p);
                            setSheet('manage');
                          }}
                        >
                          <MoreHorizontal size={21} />
                        </button>
                      )}
                    </div>
                    {active || p.status === 'archived' ? (
                      <ListingTypeQuickActions
                        listingId={p.id}
                        pair={p}
                        name={name}
                        modeBlockedReason={
                          p.can_change_mode || p.status === 'archived'
                            ? null
                            : p.mode_blocked_reason || 'This pair is reserved.'
                        }
                        activeTradeId={p.active_trade_id}
                        onUpdated={(patch) => updated(p, patch)}
                      />
                    ) : edit ? (
                      <Link className="gv-secondary" href={pairPath(p.id) + '/edit'}>
                        {p.status === 'draft' ? 'Finish draft' : 'Edit archived pair'}
                      </Link>
                    ) : (
                      <span className="gv-history">
                        {p.status === 'pending_sale' ? 'Sale pending' : p.status}
                      </span>
                    )}
                  </article>
                );
              })}
            </div>
          </>
        ) : (
          <div className="gv-empty">
            <Camera size={40} />
            <h2>{filter === 'all' ? 'Add your first pair' : 'No pairs here yet'}</h2>
            <p>Sell, trade, take offers or show off a pair in your vault.</p>
            {filter !== 'all' && (
              <button className="gv-secondary" onClick={() => setFilter('all')}>
                See all pairs
              </button>
            )}
          </div>
        )}
        {sheet === 'add' && <PostSheet close={close} />}
        {sheet === 'share' && selected && <VaultShare id={selected.id} close={close} />}
        {selected && (sheet === 'manage' || sheet === 'archive' || sheet === 'delete') && (
          <Sheet label="Manage pair" close={close}>
            <div className="gv-panel">
              <p className="gm-kicker">My Vault</p>
              <h2>{shoeName(selected)}</h2>
              {sheet === 'manage' ? (
                <>
                  <Link className="gv-secondary" href={pairPath(selected.id) + '/edit'}>
                    Edit photos and details
                  </Link>
                  {selected.can_archive && (
                    <button className="gv-secondary" onClick={() => setSheet('archive')}>
                      Archive pair
                    </button>
                  )}
                  {selected.can_delete && (
                    <button className="gv-danger" onClick={() => setSheet('delete')}>
                      Delete pair
                    </button>
                  )}
                </>
              ) : (
                <>
                  <p>
                    {sheet === 'delete'
                      ? 'Delete this pair permanently? You can’t undo this.'
                      : 'Remove this pair from the public market and keep it under Hidden? Previously shared photo links can still work.'}
                  </p>
                  <button
                    className={sheet === 'delete' ? 'gv-danger' : 'gv-primary'}
                    disabled={busy}
                    onClick={() => remove(sheet)}
                  >
                    {busy ? 'Saving…' : sheet === 'delete' ? 'Delete permanently' : 'Archive pair'}
                  </button>
                  <button disabled={busy} className="gv-secondary" onClick={close}>
                    Cancel
                  </button>
                </>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
          </Sheet>
        )}
      </div>
    </div>
  );
}
