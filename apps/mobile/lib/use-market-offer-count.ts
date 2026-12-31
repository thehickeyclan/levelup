import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import { apiFetch } from './api';
import { useAuth } from './auth';
import { TENANT_SLUG } from './config';

const unknown = {offers:null,inbox:null,vault:null,saved:null} as Record<'offers'|'inbox'|'vault'|'saved',number|null>;
export function useMarketOfferCount() {
  const { user, loading } = useAuth();
  const owner = !loading && TENANT_SLUG === 'guild' ? user?.id : undefined;
  const key = owner ? TENANT_SLUG + ':' + owner : '';
  const [snapshot, setSnapshot] = useState<{key: string; value: typeof unknown}>();
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++version.current;
    if (!owner) { setSnapshot(undefined); return; }
    let value = {...unknown};
    try {
      const data = await apiFetch<Partial<typeof unknown>>('/api/market/nav-counts', {
        cache: 'no-store', headers: {'x-market-count-owner': owner},
      });
      for (const key of Object.keys(unknown) as (keyof typeof unknown)[]) { const n=data[key]; if (typeof n==='number' && Number.isSafeInteger(n) && n>=0) value[key]=n; }
    } catch { /* unavailable, never manufacture zero */ }
    if (version.current === request) setSnapshot({key, value});
  }, [owner, key]);
  useEffect(() => {
    void refresh();
    if (!owner) return;
    const resume = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); });
    const update = DeviceEventEmitter.addListener('guild-market-attention-changed', () => void refresh());
    return () => { ++version.current; resume.remove(); update.remove(); };
  }, [owner, refresh]);
  const counts = snapshot?.key === key ? snapshot.value : unknown;
  return { count: counts.offers, counts, refresh };
}
