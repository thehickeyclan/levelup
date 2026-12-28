'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

const TABS = [
  { id: 'browse', href: '/market', label: 'Browse', match: (p: string) => p === '/market' },
  {
    id: 'collection',
    href: '/market/my-listings',
    label: 'My Vault',
    match: (p: string) => p.startsWith('/market/my-listings'),
  },
  {
    id: 'offers',
    href: '/market/offers',
    label: 'Offers',
    match: (p: string) => p.startsWith('/market/offers'),
  },
  {
    id: 'messages',
    href: '/messages?filter=market',
    label: 'Messages',
    match: (p: string) => p === '/messages',
  },
  {
    id: 'orders',
    href: '/market/orders',
    label: 'Orders',
    match: (p: string) => p.startsWith('/market/orders'),
  },
] as const;

function tabLabel(tab: (typeof TABS)[number], browseCount?: number, myCollectionCount?: number): string {
  if (tab.id === 'browse' && browseCount != null) {
    return `Browse (${browseCount})`;
  }
  if (tab.id === 'collection' && myCollectionCount != null) {
    return `My Vault (${myCollectionCount})`;
  }
  return tab.label;
}

export function MarketSubNav({
  pendingOffers = 0,
  browseCount,
  myCollectionCount,
}: {
  pendingOffers?: number;
  browseCount?: number;
  myCollectionCount?: number;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Market" className="flex justify-between border-b border-border">
      {TABS.map((tab) => {
        const active = tab.match(pathname);
        return (
          <Link
            key={tab.href}
            aria-current={active ? 'page' : undefined}
            href={tab.href}
            className={cn(
              'flex items-center justify-center min-h-12 px-0.5 sm:px-3 text-xs min-[375px]:text-[13px] sm:text-sm font-medium border-b-2 -mb-px transition-colors',
              active
                ? 'border-accent text-accent'
                : 'border-transparent text-muted-foreground hover:text-foreground'
            )}
          >
            <span className="sm:hidden">{tab.label}</span>
            <span className="hidden sm:inline">{tabLabel(tab, browseCount, myCollectionCount)}</span>
            {tab.href === '/market/offers' && pendingOffers > 0 ? (
              <span className="ml-1.5 inline-flex items-center justify-center min-w-[16px] h-4 rounded-full bg-accent text-accent-foreground text-[10px] font-bold px-1">
                {pendingOffers > 99 ? '99+' : pendingOffers}
              </span>
            ) : null}
          </Link>
        );
      })}
    </nav>
  );
}
