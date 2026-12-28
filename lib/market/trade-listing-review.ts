import { sanitizeBuyerListingDescription } from './sanitize-listing-description';
import {
  listingHeroImageUrl,
  type MarketListingImageRow,
  primaryListingImageUrl,
} from '@/lib/market/listing-images';
import { listingConditionDisplay, type MarketWearState } from '@/lib/market/wear-state';

export type TradeOfferListingReview = {
  id: string;
  title: string;
  brand: string;
  model: string;
  size: number;
  model_year: number | null;
  wear_state: MarketWearState;
  condition: string;
  condition_label: string;
  description: string | null;
  image_urls: string[];
};

type ListingRow = {
  id: string;
  title: string;
  brand: string;
  model: string;
  size: number;
  model_year?: number | null;
  condition: string;
  wear_state?: string | null;
  description?: string | null;
  market_listing_images?: MarketListingImageRow[] | null;
};

export function mapTradeListingReview(row: ListingRow): TradeOfferListingReview {
  const images = [...(row.market_listing_images ?? [])].sort(
    (a, b) => a.display_order - b.display_order
  );
  const imageUrls = images.map((img, i) => listingHeroImageUrl(img, i === 0));
  const wearState = (row.wear_state as MarketWearState) || 'used';

  return {
    id: row.id,
    title: row.title,
    brand: row.brand,
    model: row.model,
    size: Number(row.size),
    model_year: row.model_year ?? null,
    wear_state: wearState,
    condition: row.condition,
    condition_label: listingConditionDisplay(wearState, row.condition),
    description: sanitizeBuyerListingDescription(row.description, row.model) || null,
    image_urls: imageUrls.length ? imageUrls : primaryListingImageUrl(images) ? [primaryListingImageUrl(images)!] : [],
  };
}

export const TRADE_LISTING_REVIEW_SELECT = `
  id, title, brand, model, size, model_year, condition, wear_state, description,
  market_listing_images(public_url, clean_public_url, use_clean, display_order)
`;
