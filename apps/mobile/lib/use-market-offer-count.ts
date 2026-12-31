import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, DeviceEventEmitter } from 'react-native';
import { apiFetch } from './api';
import { useAuth } from './auth';
import { TENANT_SLUG } from './config';

export function useMarketOfferCount() {
  const { user, loading } = useAuth();
  const owner = !loading && TENANT_SLUG === 'guild' ? user?.id : undefined;
  const key = owner ? TENANT_SLUG + ':' + owner : '';
  const [snapshot, setSnapshot] = useState<{key: string; value: number | null}>();
  const version = useRef(0);
  const refresh = useCallback(async () => {
    const request = ++version.current;
    if (!owner) { setSnapshot(undefined); return; }
    let value: number | null = null;
    try {
      const data = await apiFetch<{offers?: number | null}>('/api/market/nav-counts', {
        cache: 'no-store', headers: {'x-market-count-owner': owner},
      });
      if (typeof data.offers === 'number' && Number.isSafeInteger(data.offers) && data.offers >= 0) value = data.offers;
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
  return { count: snapshot?.key === key ? snapshot.value : null, refresh };
}
