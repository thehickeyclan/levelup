'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { PostSheet } from './market-stories';
export function MarketSubNav({
  pendingOffers = 0,
}: {
  pendingOffers?: number;
  browseCount?: number;
  myCollectionCount?: number;
}) {
  const path = usePathname(),
    [open, toggle] = useState(false);
  return (
    <>
      <nav
        aria-label="Market"
        className="grid grid-cols-5 gap-1 border-b border-white/15 py-2 text-center text-xs min-[390px]:text-sm"
      >
        {[
          ['Shop', '/market'],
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
              className="flex min-h-11 items-center justify-center font-semibold text-white/80 aria-[current=page]:text-accent"
            >
              {name}
            </Link>
          ) : (
            <button
              key={name}
              className="min-h-11 rounded-full bg-accent font-bold text-black"
              onClick={() => toggle(true)}
            >
              + Add
            </button>
          ),
        )}
      </nav>
      <div className="flex flex-wrap gap-x-5 text-sm text-muted-foreground">
        <Link className="py-3" href="/market/offers">
          Offers {pendingOffers > 0 ? '(' + pendingOffers + ')' : ''}
        </Link>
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
