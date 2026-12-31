'use client';
import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { useAuth } from '@/lib/auth/use-auth';
import { useTenant } from '@/components/theme-provider';
import { unknownMarketCounts, type MarketNavCounts } from '@/lib/market/nav-counts';
const event = 'guild-market-counts-changed';
export function refreshMarketNavCounts() { window.dispatchEvent(new Event(event)); }
export function useMarketNavCounts(enabled = true) {
  const { user, loading } = useAuth();
  const tenant = useTenant();
  const path = usePathname();
  const query = useSearchParams().toString();
  const owner = enabled && !loading && tenant.slug === 'guild' ? user?.id : undefined;
  const key = owner ? `${tenant.slug}:${owner}` : '';
  const [snapshot, setSnapshot] = useState<{ key: string; counts: MarketNavCounts }>();
  useEffect(() => {
    if (!owner) { setSnapshot(undefined); return; }
    let active = true, controller: AbortController | undefined;
    const refresh = async () => {
      controller?.abort();
      const current = new AbortController(); controller = current;
      try {
        const res = await fetch('/api/market/nav-counts', { cache: 'no-store', signal: current.signal, headers: { 'x-market-count-owner': owner } });
        const counts = res.ok ? await res.json() : unknownMarketCounts;
        if (active && !current.signal.aborted) setSnapshot({ key, counts });
      } catch { if (active && !current.signal.aborted) setSnapshot({ key, counts: unknownMarketCounts }); }
    };
    void refresh();
    const focus = () => { if (document.visibilityState === 'visible') void refresh(); };
    const interval = window.setInterval(focus, 15000);
    window.addEventListener(event, focus); window.addEventListener('focus', focus); document.addEventListener('visibilitychange', focus);
    return () => { active = false; controller?.abort(); window.clearInterval(interval); window.removeEventListener(event, focus); window.removeEventListener('focus', focus); document.removeEventListener('visibilitychange', focus); };
  }, [owner, key, path, query]);
  return { signedIn: Boolean(owner), counts: snapshot?.key === key ? snapshot.counts : unknownMarketCounts };
}
