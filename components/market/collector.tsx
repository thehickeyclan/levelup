'use client';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Camera, LockKeyhole, Share2 } from 'lucide-react';
import { FavoriteRow } from './favorite-row';
import { MarketSubNav } from './market-sub-nav';
import { type FavoritePair, type Cabinet, type Choice, type Entry, safeShare, shareText } from '@/apps/mobile/lib/collector';
import { shoeName, pairLabel, type StoryShoe } from '@/apps/mobile/lib/market-stories';
const btn =
  'inline-flex items-center justify-center min-h-11 rounded-xl border border-white/20 px-3 text-sm font-semibold gap-2';
const gold = btn + ' bg-accent text-black';
const field = 'min-h-12 w-full min-w-0 bg-black rounded-xl border border-white/20 p-3 text-base';
async function api(path: string, body?: unknown) {
  const res = await fetch(
    '/api/market/' + path,
    body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { cache: 'no-store' },
  );
  const data = await res.json();
  if (!res.ok) throw Error(data.error || 'Please try again.');
  return data;
}
async function jpeg(file: File) {
  const image = await createImageBitmap(file),
    scale = Math.min(1, 1400 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = image.width * scale;
  canvas.height = image.height * scale;
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return canvas.toDataURL('image/jpeg', 0.86).split(',')[1];
}
export function Collector() {
  const params = useSearchParams(),
    router = useRouter();
  const [mode, switchTo] = useState(params.get('mode') || 'saved'),
    [data, set] = useState<Cabinet>(),
    [favorites, heart] = useState<FavoritePair[]>([]),
    [pairs, mine] = useState<StoryShoe[]>([]);
  const [brand, b] = useState(params.get('brand') || ''),
    [model, m] = useState(params.get('model') || ''),
    [size, s] = useState(params.get('size') || ''),
    [budget, price] = useState(''),
    [trade, swap] = useState(false);
  const [error, show] = useState(''),
    [busy, wait] = useState(false),
    [pic, preview] = useState(''),
    [sharing, share] = useState(false);
  async function refresh() {
    const cabinet: Cabinet = await api('collector');
    set(cabinet);
    s((old) => old || String(cabinet.entries.find((x) => x.kind === 'size')?.details.size || ''));
  }
  useEffect(() => {
    void refresh().catch((e) => show(e.message));
    void api('my')
      .then((d) => {
        heart(d.watching || []);
        mine(d.groups?.pairs || []);
      })
      .catch(() => show('Could not load favorites.'));
  }, []);
  const wants = data?.entries.filter((x) => x.kind === 'want') || [],
    personal = data?.entries.filter((x) => x.kind === 'private') || [];
  const filter = new URLSearchParams({ q: [brand, model].filter(Boolean).join(' '), size }).toString();
  async function save(body: object) {
    wait(true);
    show('');
    try {
      await api('collector', body);
      window.dispatchEvent(new Event('guild-market-counts-changed'));
      await refresh();
      switchTo('saved');
      b('');
      m('');
      price('');
      swap(false);
      preview('');
    } catch (e) {
      show((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function scan(file: File) {
    wait(true);
    show('');
    b('');
    m('');
    preview('');
    try {
      const base64 = await jpeg(file);
      preview('data:image/jpeg;base64,' + base64);
      const r = await api('shoe-scan', { images: [{ base64, media_type: 'image/jpeg' }] });
      const guessed = r.canonical || r.result;
      b(guessed?.brand || '');
      m(guessed?.model || '');
    } catch {
      show('Could not identify the shoe. Enter the details below.');
    } finally {
      wait(false);
    }
  }
  function list(type: string) {
    router.push('/market/listing/new?' + new URLSearchParams({ type, brand, model, size }));
  }
  const view = (row: Entry) => (
    <div key={row.id} className="flex items-center justify-between gap-2 border-b border-white/15 py-3">
      {row.kind === 'private' ? (
        <span className="break-words min-w-0">
          {row.details.brand} {row.details.model}
          <small className="block text-white/70">US M {row.details.size}</small>
        </span>
      ) : (
        <Link
          prefetch={false}
          href={
            '/market?' +
            new URLSearchParams({
              q: row.details.brand + ' ' + row.details.model,
              size: String(row.details.size),
            })
          }
          className="break-words min-w-0"
        >
          {row.details.brand} {row.details.model}
          <small className="block text-white/70">
            US M {row.details.size} {row.details.budget ? ' · Up to $' + row.details.budget : ''}{' '}
            {row.details.trade ? ' · Trade matches on' : ''}
          </small>
        </Link>
      )}
      <button
        className={btn}
        disabled={busy}
        onClick={() => {
          if (confirm('Remove this pair from your list?')) void save({ kind: row.kind, remove: row.id });
        }}
      >
        Remove
      </button>
    </div>
  );
  return (
    <main className="gm-store min-h-screen mx-auto max-w-xl px-4 pt-4 pb-28">
      <MarketSubNav />
      <div className="space-y-5">
        <h1 className="text-3xl font-bold">
          {{
            saved: 'Saved',
            scan: 'Find by photo',
            want: 'Add to Wanted',
            private: 'Private Vault',
            size: 'My size',
            deal: 'Sell or trade',
          }[mode] || 'Saved'}
        </h1>
        {error && (
          <p role="alert" className="text-amber-200">
            {error}
          </p>
        )}
        {mode === 'saved' ? (
          <>
            <div className="flex flex-wrap gap-2">
              <button className={gold} onClick={() => switchTo('want')}>
                + Wanted
              </button>
              <button className={btn} onClick={() => switchTo('scan')}>
                <Camera size={18} />
                Scan
              </button>
              <button className={btn} onClick={() => switchTo('size')}>
                My size {size}
              </button>
            </div>
            {size && (
              <Link href={'/market?size=' + size} className="block text-accent">
                Shop US men’s {size} →
              </Link>
            )}
            {!!data?.matches.length && (
              <section>
                <h2 className="text-xl font-bold">Matches</h2>
                {data.matches.map((p) => (
                  <Link key={p.id} href={'/market/listing/' + p.id} className="flex items-center gap-3 py-3">
                    {p.primary_image_url && (
                      <img
                        src={p.primary_image_url}
                        alt=""
                        className="size-16 object-contain rounded-lg bg-white"
                      />
                    )}
                    <span>
                      {shoeName(p)} · US M {p.size}
                      <strong className="block text-accent">
                        {p.exchange
                          ? 'Trade match · Offer your ' +
                            (pairs.find((x) => x.id === p.exchange)?.model || 'pair')
                          : pairLabel(p)}{' '}
                        →
                      </strong>
                    </span>
                  </Link>
                ))}
              </section>
            )}
            <section>
              <h2 className="text-xl font-bold">Wanted</h2>
              <p className="text-sm text-white/65">Tap a pair to search. Your budget stays private.</p>
              {data && !wants.length && (
                <button className="py-4 text-accent" onClick={() => switchTo('want')}>
                  What pair are you looking for? →
                </button>
              )}
              {wants.map(view)}
              {data?.limited && <small>Showing recent matches. Tap a pair for full search.</small>}
              {!!wants.length && (
                <button className={btn + ' mt-4'} onClick={() => share(true)}>
                  <Share2 size={16} />
                  Share Wanted
                </button>
              )}
            </section>
            {sharing && (
              <WantedPreview items={wants.slice(0, 5).map((w) => w.details)} close={() => share(false)} />
            )}
            <section>
              <h2 className="flex items-center gap-2 text-xl font-bold">
                <LockKeyhole size={18} />
                Private Vault
              </h2>
              <p className="text-sm text-white/65">Only you can see these pairs. No offers or matches.</p>
              {personal.map(view)}
              <button className="py-3 text-accent" onClick={() => switchTo('private')}>
                + Add a private pair
              </button>
            </section>
            {!!favorites.length && (
              <section>
                <h2 className="text-xl font-bold">Favorites</h2>
                <div className="mt-3 grid gap-3">
                  {favorites.map((p) => <FavoriteRow key={p.id} pair={p} />)}
                </div>
              </section>
            )}
            {data && (
              <Link className={btn} href={'/market/seller/' + data.store}>
                View my storefront →
              </Link>
            )}
          </>
        ) : (
          <>
            {mode === 'scan' && (
              <>
                <label className={btn + ' w-full py-4'}>
                  <Camera size={19} />
                  {busy ? 'Identifying…' : 'Take a photo or choose a screenshot'}
                  <input
                    type="file"
                    className="sr-only"
                    accept="image/*"
                    disabled={busy}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void scan(f);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>
                {pic && (
                  <img
                    src={pic}
                    alt="Your reference"
                    className="h-40 w-full rounded-xl bg-white object-contain"
                  />
                )}
                <p className="text-sm text-white/70">
                  Check the suggested model. A reference photo stays off your listing.
                </p>
              </>
            )}
            {mode !== 'size' && (
              <>
                <label className="block">
                  Brand
                  <input
                    className={field}
                    value={brand}
                    disabled={busy}
                    maxLength={48}
                    onChange={(e) => b(e.target.value)}
                    placeholder="ASICS"
                  />
                </label>
                <label className="block">
                  Model
                  <input
                    className={field}
                    value={model}
                    disabled={busy}
                    maxLength={48}
                    onChange={(e) => m(e.target.value)}
                    placeholder="EX-EO"
                  />
                </label>
              </>
            )}
            <label className="block">
              US men’s size
              <input
                className={field}
                inputMode="decimal"
                placeholder="9.5"
                value={size}
                onChange={(e) => s(e.target.value)}
              />
            </label>
            {mode === 'want' && (
              <>
                <input
                  aria-label="Private budget in dollars"
                  className={field}
                  inputMode="numeric"
                  placeholder="Max price in dollars (optional, private)"
                  value={budget}
                  onChange={(e) => price(e.target.value)}
                />
                <label className="flex gap-3">
                  <input type="checkbox" checked={trade} onChange={(e) => swap(e.target.checked)} />
                  Show mutual matches for pairs I offer for trade
                </label>
              </>
            )}
            <div className="grid gap-2">
              {mode === 'scan' ? (
                <>
                  <button
                    className={gold}
                    disabled={busy || !model}
                    onClick={() => router.push('/market?' + filter)}
                  >
                    Find this shoe
                  </button>
                  <button className={btn} onClick={() => switchTo('want')}>
                    Add to Wanted
                  </button>
                  <button className={btn} onClick={() => switchTo('private')}>
                    Add to my private Vault
                  </button>
                  <button className={btn} onClick={() => switchTo('deal')}>
                    Sell or trade
                  </button>
                </>
              ) : mode === 'deal' ? (
                ['sell', 'trade', 'offers', 'vault'].map((type, i) => (
                  <button className={btn} key={type} onClick={() => list(type)}>
                    {['Sell', 'Trade', 'Take offers', 'Showcase'][i]}
                  </button>
                ))
              ) : (
                <button
                  className={gold}
                  disabled={busy}
                  onClick={() =>
                    void save({ kind: mode, brand, model, size: Number(size), budget: Number(budget), trade })
                  }
                >
                  {busy ? 'Saving…' : mode === 'private' ? 'Save privately' : 'Save'}
                </button>
              )}
              <button
                className={btn}
                disabled={busy}
                onClick={() => {
                  switchTo('saved');
                  show('');
                }}
              >
                Back to Saved
              </button>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
function WantedPreview({ items, close }: { items: Choice[]; close: () => void }) {
  const [url, set] = useState(''),
    [msg, notify] = useState('');
  useEffect(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#090909';
    c.fillRect(0, 0, 1080, 1920);
    c.fillStyle = '#dbb877';
    c.font = 'bold 44px Arial';
    c.fillText('G U I L D   M A R K E T', 80, 295);
    c.font = 'bold 110px Arial';
    c.fillStyle = 'white';
    c.fillText('MOST WANTED', 76, 480, 924);
    const lines = safeShare(items);
    lines.forEach((text, i) => {
      c.fillStyle = '#383838';
      c.fillRect(80, 600 + 152 * i, 916, 2);
      c.fillStyle = 'white';
      c.font = lines.length === 1 ? 'bold 76px Arial' : 'bold 54px Arial';
      if (lines.length === 1) {
        const [shoe, size] = text.split(' · US M ');
        c.fillText(shoe, 80, 855, 920);
        c.fillStyle = '#dbb877';
        c.font = 'bold 158px Arial';
        c.fillText('US M ' + size, 80, 1080, 920);
      } else c.fillText(text, 80, 697 + 152 * i, 920);
    });
    c.fillStyle = '#dbb877';
    c.font = 'bold 44px Arial';
    c.fillText('Have a pair? List it on Guild.', 80, 1500);
    c.font = '38px Arial';
    c.fillText('wrestlingguild.com/market', 80, 1580);
    set(canvas.toDataURL());
  }, [items]);
  return (
    <section className="space-y-3">
      <p>Story preview · Up to five pairs. Your budget stays private.</p>
      {url && <img className="w-48 rounded-xl border" src={url} alt="Wanted story" />}
      <div className="flex flex-wrap gap-2">
        <a href={url} download="Guild-Wanted.png" className={gold}>
          Save Story
        </a>
        <button
          className={btn}
          onClick={async () => {
            const text = shareText(items, location.origin + '/market');
            try {
              const blob = await (await fetch(url)).blob();
              const file = new File([blob], 'Guild-Wanted.png', { type: 'image/png' });
              if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
              else if (navigator.share) await navigator.share({ text });
              else {
                await navigator.clipboard.writeText(text);
                notify('Copied');
              }
            } catch {
              notify('Share canceled.');
            }
          }}
        >
          Share Wanted
        </button>
        <button className={btn} onClick={close}>
          Close
        </button>
      </div>
      {msg}
    </section>
  );
}
