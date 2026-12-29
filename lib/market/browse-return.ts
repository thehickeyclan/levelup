import { useEffect, useState } from 'react';

const key = 'guild.market.browse';
type ReturnPoint = { id: string; query: string; saved: boolean; y: number; loaded: number; time: number };

// Tab-local only. Never include browsing history in the public product URL.
export function rememberBrowse(id: string, saved: boolean, loaded: number) {
  const point: ReturnPoint = {
    id, query: window.location.search, saved, y: window.scrollY, loaded, time: Date.now(),
  };
  try { window.sessionStorage.setItem(key, JSON.stringify(point)); } catch { /* Storage disabled */ }
}

export function readBrowse(): ReturnPoint | null {
  try {
    const point = JSON.parse(window.sessionStorage.getItem(key) || 'null');
    if (!point || typeof point.id !== 'string' || typeof point.query !== 'string' ||
        (point.query && !point.query.startsWith('?')) || typeof point.saved !== 'boolean' ||
        !Number.isFinite(point.y) || !Number.isSafeInteger(point.loaded) || point.loaded > 50060 ||
        !Number.isFinite(point.time) || Date.now() - point.time > 1800000) return null;
    return point;
  } catch { return null; }
}

export function useMarketBack(id: string) {
  const [href, setHref] = useState('/market');
  useEffect(() => {
    const point = readBrowse();
    setHref(point?.id === id ? '/market' + point.query : '/market');
  }, [id]);
  return href;
}

export function useBrowseRestore(
  stock: { rows?: unknown[]; more?: boolean; busy: boolean; failed: boolean; next: () => void },
  signedIn: boolean, saved: boolean, setSaved: (saved: boolean) => void, heartsReady: boolean,
) {
  const [point, resume] = useState<ReturnPoint | null>(null);
  useEffect(() => {
    const prior = readBrowse();
    if (!prior || prior.query !== window.location.search) return;
    if (prior.saved && !signedIn) return;
    setSaved(prior.saved);
    resume(prior);
  }, [signedIn, setSaved]);
  useEffect(() => {
    if (!point) return;
    function clear() {
      resume(null);
      try { window.sessionStorage.removeItem(key); } catch { /* Storage disabled */ }
    }
    if (point.query !== window.location.search || saved !== point.saved || stock.failed) return clear();
    if (saved ? !heartsReady : stock.busy || !stock.rows) return;
    if (!saved && stock.more && stock.rows && stock.rows.length < point.loaded) {
      stock.next();
      return;
    }
    const frame = requestAnimationFrame(() => {
      window.scrollTo({ top: point.y, behavior: 'instant' });
      clear();
    });
    return () => cancelAnimationFrame(frame);
  }, [point, saved, heartsReady, stock.busy, stock.rows, stock.more, stock.failed]);
}
