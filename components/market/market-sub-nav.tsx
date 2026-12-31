'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { useMarketNavCounts } from '@/lib/hooks/use-market-nav-counts';
import { badgeText } from '@/lib/market/nav-counts';
import { PostSheet } from './market-stories';
export function MarketSubNav({
  compactOnMobile = false,
}: {
  pendingOffers?: number;
  compactOnMobile?: boolean;
  browseCount?: number;
  myCollectionCount?: number;
}) {
  const path = usePathname(),
    [open, toggle] = useState(false);
  const { signedIn, counts } = useMarketNavCounts();
  const badges: Record<string, number | null> = { Offers: counts.offers, Saved: counts.saved, Inbox: counts.inbox, Vault: counts.vault };
  return (
    <>
      <nav
        aria-label="Market"
        className={`grid ${compactOnMobile ? 'grid-cols-4 md:grid-cols-6' : 'grid-cols-3 md:grid-cols-6'} gap-1 border-b border-white/15 py-1 text-center text-xs min-[390px]:text-sm`}
      >
        {[
          ['Shop', '/market'],
          ...(signedIn ? [['Offers', '/market/offers']] : []),
          ['Saved', '/market/collect'],
          ['Add', ''],
          ['Inbox', '/messages?filter=market'],
          ['Vault', '/market/my-listings'],
        ].map(([name, url]) =>
          url ? (
            <Link
              key={name}
              href={url}
              aria-current={path === url ? 'page' : undefined}
              className={`${compactOnMobile && name === 'Shop' ? 'hidden md:flex' : 'flex'} min-h-11 min-w-0 flex-wrap items-center justify-center gap-1 font-semibold text-white/80 aria-[current=page]:text-accent ${name === 'Offers' ? 'rounded-lg border border-accent !text-foreground' : ''}`}
              aria-label={signedIn && name in badges ? `${name}, ${badges[name] == null ? 'count unavailable' : badgeText(badges[name]) + (name === 'Inbox' ? ' unread messages' : name === 'Offers' ? ' offers awaiting your response' : ' pairs')}` : undefined}
            >
              {name}{signedIn && name in badges && <span aria-hidden className="rounded-full bg-accent px-1.5 py-0.5 text-[10px] font-bold break-all max-w-full leading-none text-black tabular-nums">{badgeText(badges[name])}</span>}
            </Link>
          ) : (
            <button
              key={name}
              className={`${compactOnMobile ? 'hidden md:block' : ''} min-h-11 rounded-full bg-accent font-bold text-black`}
              onClick={() => toggle(true)}
            >
              + Add
            </button>
          ),
        )}
      </nav>
      <div className={`${compactOnMobile ? 'hidden md:flex' : 'flex'} flex-wrap gap-x-5 text-sm text-muted-foreground`}>
        <Link className="py-3" href="/market/orders">
          Orders
        </Link>
        <Link className="py-3" href="/training?tab=mine">
          My training
        </Link>
      </div>
      {open && <PostSheet close={() => toggle(false)} />}
    </>
  );
}
