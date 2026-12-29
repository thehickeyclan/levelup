import { stockTerms, validSize } from './collector';

export function requestedSize(value: unknown) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !/^\d{1,2}(?:\.[05])?$/.test(value))) return null;
  const size = Number(value);
  return validSize(size) ? size : null;
}

export function searchSize(query: string, filter: string) {
  return requestedSize(filter) ?? stockTerms(query).size;
}

export function sizeSuffix(value: unknown) {
  const size = requestedSize(value);
  return size ? '?size=' + size : '';
}

// Never substitute a different size when the one the shopper picked sells out.
export function selectInStock(rows: readonly { size_us: number; quantity: number }[], value: unknown) {
  const wanted = requestedSize(value) ?? (rows.length === 1 ? rows[0].size_us : null);
  return rows.some((row) => row.quantity > 0 && row.size_us === wanted) ? wanted : null;
}

// Resume a listing only. Sign-in must never replay a purchase, message or offer.
export function listingReturn(id: unknown, value: unknown) {
  if (typeof id !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(id)) return null;
  const size = requestedSize(value);
  return { pathname: '/listing/[id]' as const, params: { id, ...(size ? { size: String(size) } : {}) } };
}
