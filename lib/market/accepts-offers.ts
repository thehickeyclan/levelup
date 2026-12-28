/** Persisted for sell and collection — both accept offers by default; sellers can opt out. Vault is legacy — treated as collection. */

export function isCollectionListingType(listingType: string): boolean {
  return listingType === 'collection' || listingType === 'vault';
}

export function normalizeListingTypeForWrite(listingType: string): string {
  return listingType === 'vault' ? 'collection' : listingType;
}

/** Collection showcase items accept unsolicited offers unless seller opted out. */
export function collectionAcceptsOffers(listing: {
  listing_type: string;
  accepts_offers?: boolean | null;
}): boolean {
  if (listing.listing_type === 'vault') return true;
  if (listing.listing_type !== 'collection') return false;
  return listing.accepts_offers !== false;
}

/** Priced sell listings accept offers under ask unless seller opted out. */
export function sellAcceptsOffers(listing: {
  listing_type: string;
  price_cents?: number | null;
  accepts_offers?: boolean | null;
}): boolean {
  if (listing.listing_type !== 'sell') return false;
  if (listing.price_cents == null || listing.price_cents <= 0) return false;
  return listing.accepts_offers !== false;
}

export function normalizeListingAcceptsOffers(
  listingType: string,
  priceCents: number | null | undefined,
  acceptsOffers: boolean | undefined | null,
): boolean {
  const type = normalizeListingTypeForWrite(listingType);
  if (type === 'collection') {
    if (acceptsOffers === false) return false;
    return true;
  }
  if (type !== 'sell') return false;
  if (priceCents == null || priceCents <= 0) return priceCents == null && acceptsOffers === true;
  if (acceptsOffers === false) return false;
  return true;
}

export function listingAllowsCashOffer(listing: {
  listing_type: string;
  price_cents: number | null;
  accepts_offers?: boolean | null;
}): boolean {
  const type = listing.listing_type;
  if (isCollectionListingType(type)) {
    return collectionAcceptsOffers(listing);
  }
  if (type === 'trade') return false;
  if (listing.price_cents == null) return true;
  return sellAcceptsOffers(listing);
}

export function listingAllowsTradeOffer(listing: { listing_type: string; open_to_trade?: boolean }): boolean {
  if (listing.listing_type === 'trade') return true;
  if (listing.listing_type === 'sell' && listing.open_to_trade) return true;
  return false;
}

/** The thread never exposes a reservation holder or the amount. Checkout rechecks eligibility. */
export function conversationOffer(
  pair?: {
    listing_type: string;
    status: string;
    price_cents: number | null;
    open_to_trade?: boolean;
    accepts_offers?: boolean | null;
    locked_buyer_id?: string | null;
  } | null,
) {
  if (!pair || pair.status !== 'active' || pair.locked_buyer_id) return null;
  if (listingAllowsCashOffer(pair)) return 'Make offer';
  return listingAllowsTradeOffer(pair) ? 'Offer trade' : null;
}
