'use client';

import { sizeSuffix } from '@/apps/mobile/lib/market-intent';
import { saleSteps, sellerSteps, sellerFees, tradeFees } from '@/apps/mobile/lib/market-terms';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowRightLeft,
  Camera,
  ChevronLeft,
  ChevronRight,
  Flag,
  Heart,
  Images,
  Play,
  ShieldCheck,
  Share2,
  Tag,
  X,
} from 'lucide-react';
import {
  canBuy,
  offerLabel,
  pairLabel,
  photos,
  shoeName,
  sizeLabel,
  wearLabel,
  start,
  step,
  safetyTip,
  photoTip,
  type Reel,
  type Cursor,
} from '@/apps/mobile/lib/market-stories';
import type { MarketBrowseListing } from '@/lib/market/browse-listings';

export type MarketReel = Reel<MarketBrowseListing>;
export function Sheet({
  children,
  label,
  close,
  story = false,
  onStep,
}: {
  onStep?: (dir: -1 | 1) => void;
  children: ReactNode;
  label: string;
  close: () => void;
  story?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = ref.current!;
    const old = document.body.style.overflow;
    node.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      node.close();
      document.body.style.overflow = old;
    };
  }, []);
  return (
    <dialog
      ref={ref}
      onKeyDown={(e) => {
        if (onStep && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
          e.preventDefault();
          onStep(e.key === 'ArrowRight' ? 1 : -1);
        }
      }}
      className={'gm-sheet' + (story ? ' gm-story' : '')}
      aria-label={label}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="gm-sheet-inner">
        <button className="gm-close" aria-label="Close" onClick={close}>
          <X size={21} />
        </button>
        {children}
      </div>
    </dialog>
  );
}
export function PostSheet({ close }: { close: () => void }) {
  return (
    <Sheet label="Post your shoes" close={close}>
      <div className="gm-prompt">
        <p className="gm-kicker">Guild Market</p>
        <h2>Add to Guild</h2>
        <Link href="/market/collect?mode=scan" onClick={close}>
          <Camera />
          <strong>Scan a shoe</strong>
          <ArrowRight />
        </Link>
        <Link href="/market/collect?mode=private" onClick={close}>
          <Images />
          <strong>Private Vault</strong>
          <ArrowRight />
        </Link>
        <Link href="/market/collect?mode=want" onClick={close}>
          <Tag />
          <strong>Add to Wanted</strong>
          <ArrowRight />
        </Link>
        {(
          [
            ['sell', 'Sell', 'Set a price and choose whether to take offers.', Tag],
            ['trade', 'Trade', 'Show your pair and say what you want in return.', ArrowRightLeft],
            ['offers', 'Accept offers', 'Get bids without setting a price.', Tag],
            ['vault', 'Showcase', 'Show your pair publicly with offers off.', Images],
          ] as const
        ).map(([id, name, copy, Icon]) => (
          <Link key={id} href={'/market/listing/new?type=' + id} onClick={close}>
            <Icon size={21} />
            <span>
              <strong>{name}</strong>
              <small>{copy}</small>
            </span>
            <ArrowRight size={17} />
          </Link>
        ))}
        <div className="gm-notice">
          <Camera size={19} />
          <span>{photoTip}</span>
        </div>
      </div>
    </Sheet>
  );
}
export function MarketHelp({ close }: { close: () => void }) {
  return (
    <Sheet label="Safer shopping" close={close}>
      <div className="gm-prompt">
        <ShieldCheck size={27} />
        <h2>Before you deal</h2>
        <p>{safetyTip}</p>
        <strong>Buying</strong>
        <p>
          Check the size tag, soles, condition and total with shipping. Ask for missing photos before paying.
        </p>
        <strong>Selling or trading</strong>
        <p>
          Check the order or trade in your account before shipping. A screenshot of a payment is easy to fake.
        </p>
        <strong>Payments and shipping</strong>
        <p>{saleSteps}</p>
        <p>{sellerSteps}</p>
        <strong>Fees</strong>
        <p>{sellerFees}</p>
        <p>{tradeFees}</p>
        <strong>Something feels off?</strong>
        <p>
          Stop the deal, tell a trusted adult and report the pair. Never send gift cards, verification codes
          or money in a chat.
        </p>
      </div>
    </Sheet>
  );
}
export function ReportPair({ id, signedIn, preferredSize }: { id: string; signedIn: boolean; preferredSize?: number | null }) {
  const [state, set] = useState<'ask' | 'choose' | 'sending' | 'sent' | 'failed'>('ask');
  async function report(reason: string) {
    set('sending');
    try {
      const res = await fetch('/api/mobile/report', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetType: 'listing', targetId: id, reason }),
      });
      if (!res.ok) throw Error();
      set('sent');
    } catch {
      set('failed');
    }
  }
  if (!signedIn)
    return (
      <Link
        className="inline-flex min-h-11 items-center gap-2 text-sm underline"
        href={'/login?redirect=' + encodeURIComponent('/market/listing/' + id + sizeSuffix(preferredSize))}
      >
        <Flag size={14} /> Sign in to report
      </Link>
    );
  if (state === 'ask')
    return (
      <button
        className="inline-flex min-h-11 items-center gap-2 text-sm underline"
        onClick={() => set('choose')}
      >
        <Flag size={14} /> Report pair
      </button>
    );
  if (state === 'sent' || state === 'sending')
    return <span role="status">{state === 'sent' ? 'Report received.' : 'Sending…'}</span>;
  return (
    <div className="flex flex-wrap gap-2 text-sm">
      <p className="w-full">
        {state === 'failed' ? 'Could not send the report. Try again.' : 'Choose a reason to send a report.'}
      </p>
      {['Spam or scam', 'Inappropriate content'].map((reason) => (
        <button key={reason} className="min-h-11 rounded-lg border px-2" onClick={() => report(reason)}>
          {reason}
        </button>
      ))}
      <button className="min-h-11 px-2 underline" onClick={() => set('ask')}>
        Cancel
      </button>
    </div>
  );
}
export function StoryRail({ reels, open }: { reels: MarketReel[]; open: (r: MarketReel) => void }) {
  if (!reels.length) return null;
  return (
    <nav className="gm-rail" aria-label="Shoe stories">
      {reels.map((reel) => (
        <button
          key={reel.key}
          onClick={() => open(reel)}
          aria-label={'Watch ' + reel.label + ' shoe stories'}
        >
          <span className="gm-ring">
            {reel.cover ? <img alt="" src={reel.cover} /> : <Play size={22} color="#111" aria-hidden />}
          </span>
          {reel.label}
        </button>
      ))}
    </nav>
  );
}
export function ShoeStory({
  preferredSize,
  reel,
  close,
  toggle,
  saved,
  signedIn,
}: {
  preferredSize?: number | null;
  reel: MarketReel;
  close: () => void;
  toggle: (id: string) => void;
  saved: Set<string> | null;
  signedIn: boolean;
}) {
  const [at, set] = useState<Cursor>(start);
  const [reporting, report] = useState(false);
  const [feedback, setFeedback] = useState<{ id: string; message: string }>();
  const [broken, setBroken] = useState('');
  const suppressClick = useRef(false);
  const touch = useRef<[number, number] | null>(null);
  const item = reel.pairs[at.pair],
    images = photos(item);
  const heart = saved?.has(item.id);
  async function share() {
    const id = item.id;
    const notify = (message: string) => setFeedback({ id, message });
    if (!/^https?:$/.test(location.protocol)) return notify('Sharing is off in this preview.');
    const url = location.origin + '/share/listing/' + encodeURIComponent(id);
    try {
      if (navigator.share) await navigator.share({ title: shoeName(item), url });
      else {
        await navigator.clipboard.writeText(url);
        notify('Link copied.');
      }
    } catch (error) {
      if (!(error instanceof Error && error.name === 'AbortError')) notify('Could not share this pair.');
    }
  }
  const go = (dir: -1 | 1, skip = false) => {
    const next = step(reel.pairs, at, dir, skip);
    if (!next) {
      close();
      return;
    }
    set(next);
    report(false);
  };
  return (
    <Sheet story onStep={go} label={reel.label + ' shoe story'} close={close}>
      <div className="gm-viewer">
        <header>
          <span>{reel.label}</span>
          <span>
            {at.pair + 1} / {reel.pairs.length}
          </span>
        </header>
        <div className="gm-meter">
          {reel.pairs.map((p, i) => (
            <i key={p.id} className={i <= at.pair ? 'gm-lit' : ''} />
          ))}
        </div>
        <div
          className="gm-photo"
          onClickCapture={(e) => {
            if (suppressClick.current && e.detail) {
              e.preventDefault();
              e.stopPropagation();
            }
            suppressClick.current = false;
          }}
          onTouchCancel={() => {
            touch.current = null;
          }}
          onTouchStart={(e) => {
            suppressClick.current = false;
            if (e.touches.length !== 1) {
              touch.current = null;
              return;
            }
            const t = e.touches[0];
            touch.current = [t.clientX, t.clientY];
          }}
          onTouchEnd={(e) => {
            if (!touch.current) return;
            const t = e.changedTouches[0],
              x = t.clientX - touch.current[0],
              y = t.clientY - touch.current[1];
            touch.current = null;
            if (Math.abs(x) > 52 && Math.abs(x) > Math.abs(y)) {
              suppressClick.current = true;
              go(x < 0 ? 1 : -1, true);
            } else if (y > 86 && y > Math.abs(x)) close();
          }}
        >
          {broken === images[at.photo] ? (
            <p className="gm-unavailable">Photo unavailable</p>
          ) : (
            <img
              draggable={false}
              onError={() => setBroken(images[at.photo])}
              key={images[at.photo]}
              alt={shoeName(item) + ' view ' + (at.photo + 1)}
              src={images[at.photo]}
            />
          )}
          <button onClick={() => go(-1)} aria-label="Previous photo or pair">
            <ChevronLeft />
          </button>
          <button onClick={() => go(1)} aria-label="Next photo or pair">
            <ChevronRight />
          </button>
        </div>
        <section className="gm-details">
          {at.pair === 0 && at.photo === 0 && reel.pairs.length > 1 && (
            <div className="gm-swipe-hint">Tap for photos · Swipe for the next pair</div>
          )}
          <div className="gm-angles">
            {images.map((url, i) => (
              <button
                key={url}
                aria-label={'View photo ' + (i + 1)}
                aria-pressed={at.photo === i}
                onClick={() => set({ ...at, photo: i })}
              >
                <img src={url} alt="" draggable={false} />
              </button>
            ))}
          </div>
          <div className="gm-name" aria-live="polite">
            <h2>{shoeName(item)}</h2>
            {canBuy(item) && <b>{pairLabel(item)}</b>}
          </div>
          <p>
            {sizeLabel(item)} · {wearLabel(item)} · {offerLabel(item)}
          </p>
          <div className="gm-actions">
            <Link href={'/market/listing/' + item.id + sizeSuffix(preferredSize)} onClick={close}>
              View listing <ArrowRight size={18} />
            </Link>
            <button
              aria-pressed={!!heart}
              aria-label={heart ? 'Unsave pair' : 'Save pair'}
              onClick={() => {
                if (!signedIn) close();
                toggle(item.id);
              }}
            >
              <Heart fill={heart ? '#f5cf79' : 'none'} />
            </button>
            <button aria-label="Share pair" onClick={() => void share()}>
              <Share2 size={19} />
            </button>
            <button
              aria-label="Report this pair"
              aria-expanded={reporting}
              onClick={() => report(!reporting)}
            >
              <Flag size={18} />
            </button>
          </div>
          {feedback?.id === item.id && <small role="status">{feedback.message}</small>}
          {reporting ? (
            <ReportPair key={item.id} id={item.id} preferredSize={preferredSize} signedIn={signedIn} />
          ) : (
            <div className="gm-skip">
              <button onClick={() => go(-1, true)} disabled={at.pair === 0}>
                Previous pair
              </button>
              <button onClick={() => go(1, true)}>
                {at.pair === reel.pairs.length - 1 ? 'Done' : 'Next pair →'}
              </button>
            </div>
          )}
        </section>
      </div>
    </Sheet>
  );
}
