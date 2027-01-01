import manifest from './display-covers.json';
import { sortListingImages, type MarketListingImageRow } from './listing-images';

// Reviewed card crops only. Never feed this URL into story or gallery photos.
// Require the full ordered gallery, including original IDs, URLs and seller choices.
// An edit, replacement, reordering, missing ID or changed clean variant retires it.
export async function displayCover(tenant: string, id: string, images?: MarketListingImageRow[] | null) {
  if (tenant !== 'guild' || !images?.length || !Object.hasOwn(manifest, id)) return null;
  const match = manifest[id as keyof typeof manifest];
  const signature = sortListingImages(images).map(i => [
    i.id, i.display_order, i.public_url, i.clean_public_url ?? null, !!i.use_clean,
  ]);
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(signature)));
  const hash = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, '0')).join('');
  return hash === match.gallery ? '/market-covers/' + match.png + '.png' : null;
}
