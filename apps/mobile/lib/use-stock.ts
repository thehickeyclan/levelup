import { useEffect, useRef, useState } from 'react';
export type StockPage<T> = { listings: T[]; more: boolean };
export function useStock<T extends { id: string }>(
  params: string,
  read: (path: string) => Promise<StockPage<T>>,
) {
  const [state, set] = useState<{ key: string; page: StockPage<T>; offset: number }>(),
    [busy, loading] = useState(false),
    [failed, fail] = useState(false);
  const generation = useRef(0);
  const current = state?.key === params ? state : undefined;
  async function queryMore(offset: number, version: number) {
    loading(true);
    fail(false);
    try {
      const path = '/api/market/discover?' + params + '&offset=' + offset;
      let data: StockPage<T>;
      try {
        data = await read(path);
      } catch (error) {
        const status = (error as { status?: number } | null)?.status;
        if (status ? status < 500 : !(error instanceof TypeError)) throw error;
        await new Promise((resolve) => setTimeout(resolve, 1000));
        if (version !== generation.current) return;
        data = await read(path);
      }
      if (version !== generation.current) return;
      const rows = [...(offset ? current?.page.listings || [] : []), ...data.listings];
      set({
        key: params,
        page: { more: data.more, listings: Array.from(new Map(rows.map((p) => [p.id, p])).values()) },
        offset: offset + 60,
      });
    } catch {
      if (version === generation.current) fail(true);
    } finally {
      if (version === generation.current) loading(false);
    }
  }
  useEffect(() => {
    const id = ++generation.current;
    fail(false);
    loading(!!params);
    if (!params) {
      set(undefined);
      return;
    }
    const timer = setTimeout(() => void queryMore(0, id), 280);
    return () => {
      clearTimeout(timer);
      generation.current++;
    };
  }, [params]);
  return {
    rows: current?.page.listings,
    more: current?.page.more,
    busy,
    failed,
    next: () => void queryMore(current?.offset || 0, ++generation.current),
    refresh: () => { if (params) void queryMore(0, ++generation.current); },
  };
}
