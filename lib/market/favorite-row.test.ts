import * as React from 'react';
import { beforeAll, afterAll, vi, describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { FavoriteRow } from '@/components/market/favorite-row';
import { favoritePhotos, favoriteLabel } from '@/apps/mobile/lib/collector';

const pair = {
  id: 'pink', brand: 'Adidas', model: 'Combat Speed 4', size: 12, status: 'active',
  primary_image_url: '/pink.webp', price_cents: null, listing_type: 'collection', accepts_offers: true,
};

describe('Saved favorites', () => {
  beforeAll(() => vi.stubGlobal('React', React));
  afterAll(() => vi.unstubAllGlobals());
  it('links the thumbnail, name, size and availability to this pair', () => {
    const html = renderToStaticMarkup(React.createElement(FavoriteRow, { pair }));
    expect(html).toMatch(/href="\/market\/listing\/pink".*<img .*src="\/pink.webp".*Adidas Combat Speed 4.*12M.*Open to offers.*<\/a>/);
  });
  it('tries the original and the remaining gallery in order if the cover fails', () => {
    expect(favoritePhotos({ ...pair, market_listing_images: [
      { display_order: 2, public_url: '/side.jpg' }, { display_order: 0, public_url: '/raw.jpg' },
      { display_order: 1, public_url: '/pink.webp' },
    ] })).toEqual(['/pink.webp', '/raw.jpg', '/side.jpg']);
  });
  it('keeps the listing accessible without a photo and never advertises a sold pair as open', () => {
    const html = renderToStaticMarkup(React.createElement(FavoriteRow, { pair: { ...pair, status: 'sold', primary_image_url: null } }));
    expect(html).toContain('Photo unavailable');
    expect(html).toContain('Sold');
    expect(html).not.toContain('Open to offers');
    expect(favoriteLabel({ ...pair, status: 'traded' })).toBe('Traded');
    expect(favoriteLabel({ ...pair, listing_type: 'sell', price_cents: 22500 })).toBe('$225');
  });
});
