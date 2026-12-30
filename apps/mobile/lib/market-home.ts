// Existing discover endpoint's non-buy-first eligibility branch orders by date.
// Explicit latest is a native display preference, not a new inventory state.
export function marketStockType(filter: string) {
  return filter === 'sell' ? 'buy' : filter === 'all' ? 'latest' : filter;
}
export function latestPairs<T extends { id: string; created_at?: string | null }>(pairs: readonly T[]) {
  return [...pairs].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '') || a.id.localeCompare(b.id));
}
