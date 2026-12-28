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
