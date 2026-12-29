export function founderIds(raw?: string) {
  const ids = raw?.split(',').map((x) => x.trim().toLowerCase()) || [];
  return ids.every((x) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(x)) ? ids : [];
}
type Live = {
  seller_id: string;
  locked_buyer_id: string | null;
  listing_type: string;
  price_cents: number | null;
  open_to_trade: boolean;
};
export function inventorySplit(rows: Live[], ids: string[]) {
  const other = ids.length ? rows.filter((p) => !ids.includes(p.seller_id)) : null;
  const available = rows.filter((p) => !p.locked_buyer_id);
  return {
    founder: other ? rows.length - other.length : null,
    other: other?.length,
    sellers: other ? new Set(other.map((p) => p.seller_id)).size : null,
    buy: available.filter((p) => p.listing_type === 'sell' && Number(p.price_cents) > 0).length,
    trade: available.filter(
      (p) => p.listing_type === 'trade' || (p.listing_type === 'sell' && p.open_to_trade),
    ).length,
  };
}

// Daily collector markers already exist. Keep only aggregate counts in the response.
export function editorCounts(result: {
  data: { owner_id: string; key: string }[] | null;
  count: number | null;
  error?: unknown;
}) {
  const { data, count, error } = result;
  if (error || !data || data.length !== count) return null;
  const days = new Map<string, Set<string>>();
  for (const row of data) {
    const seen = days.get(row.owner_id) ?? new Set<string>();
    seen.add(row.key);
    days.set(row.owner_id, seen);
  }
  return { editors: days.size, returning: [...days.values()].filter((seen) => seen.size > 1).length };
}

// A snapshot of records created in one window, not an event history.
export function statusSnapshot(result: {
  data: { status: string }[] | null;
  count: number | null;
  error?: unknown;
}) {
  const { data, count, error } = result;
  if (error || !data || data.length !== count) return null;
  const counts = new Map<string, number>();
  for (const row of data) counts.set(row.status, (counts.get(row.status) ?? 0) + 1);
  return (...states: string[]) => states.reduce((total, state) => total + (counts.get(state) ?? 0), 0);
}
