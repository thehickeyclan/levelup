import { listingAllowsCashOffer } from './accepts-offers';

type Availability = {
  status: string;
  listing_type: string;
  price_cents: number | null;
  accepts_offers?: boolean | null;
  open_to_trade?: boolean | null;
  open_to_boot?: boolean | null;
};

// The edit form sends all settings even if only the description changed.
// Apply publication requirements when a pair goes live or adds a deal option.
export function requiredListingPhotos(before: Availability, after: Availability): 0 | 1 | 3 {
  if (after.status !== 'active') return 0;
  const deal = after.listing_type !== 'collection' || after.accepts_offers !== false ||
    after.open_to_trade || after.open_to_boot;
  if (before.status !== 'active' || before.listing_type !== after.listing_type) return deal ? 3 : 1;
  const addsBuyNow = after.listing_type === 'sell' && (after.price_cents ?? 0) > 0 && (before.price_cents ?? 0) <= 0;
  if (addsBuyNow ||
      (!listingAllowsCashOffer(before) && listingAllowsCashOffer(after)) ||
      (!before.open_to_trade && after.open_to_trade) ||
      (!before.open_to_boot && after.open_to_boot)) return 3;
  return 0;
}
