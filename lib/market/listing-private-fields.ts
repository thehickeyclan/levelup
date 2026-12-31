/** Seller-only listing fields — strip from API responses for buyers and public views. */
export const SELLER_PRIVATE_LISTING_FIELDS = [
  'purchase_source',
  'purchase_price_cents',
  'purchased_at',
  'collector_notes',
  'locked_buyer_id',
  'market_ai_analysis',
  'condition_source',
  'condition_summary',
  'condition_score',
  'condition_breakdown',
  'cosmetic_score',
  'cosmetic_summary',
  'listing_tip',
  'pending_offer_count',
  'offer_count',
  'offers_count',
] as const;

export type SellerPrivateListingField = (typeof SELLER_PRIVATE_LISTING_FIELDS)[number];

export function stripSellerPrivateListingFields<T extends Record<string, unknown>>(listing: T): T {
  const out = { ...listing };
  for (const key of SELLER_PRIVATE_LISTING_FIELDS) {
    delete out[key];
  }
  return out;
}
