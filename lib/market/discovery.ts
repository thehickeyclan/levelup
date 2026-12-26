import { collectionAcceptsOffers } from './accepts-offers';
type Pair = {
  listing_type: string;
  accepts_offers?: boolean | null;
  open_to_trade?: boolean | null;
  price_cents: number | null;
};
export function buyNow(p: Pair) {
  return p.listing_type === 'sell' && (p.price_cents ?? 0) > 0;
}
export function offerOnly(p: Pair) {
  return collectionAcceptsOffers(p) || (p.listing_type === 'sell' && p.price_cents === null);
}
export function marketOrder(p: Pair) {
  if (buyNow(p)) return 0;
  if (offerOnly(p)) return 1;
  if (p.listing_type === 'trade' || p.open_to_trade) return 2;
  return 3;
}
export function matchesText(
  p: { brand: string; model: string; title: string; colorway: string | null; size: number },
  query: string,
) {
  const text = [p.brand, p.model, p.title, p.colorway, p.size].join(' ').toLowerCase();
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
