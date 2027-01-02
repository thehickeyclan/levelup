// Existing discover endpoint's non-buy-first eligibility branch orders by date.
// Explicit latest is a native display preference, not a new inventory state.
export function marketStockType(filter: string) {
  return filter === 'sell' ? 'buy' : filter === 'all' ? 'latest' : filter;
}
export function latestPairs<T extends { id: string; created_at?: string | null; last_published_at?: string | null }>(pairs: readonly T[]) {
  // Server timestamps have microsecond precision. Retain it across page boundaries.
  const time = (value?: string | null) => {
    if (!value) return 0;
    const fraction = value.match(/\.(\d+)/)?.[1] ?? '';
    return Date.parse(value) * 1000 + Number(fraction.padEnd(6, '0').slice(3, 6));
  };
  return [...pairs].sort((a, b) =>
    time(b.last_published_at) - time(a.last_published_at) ||
    time(b.created_at) - time(a.created_at) || a.id.localeCompare(b.id));

}
