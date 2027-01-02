import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { FeaturedShoes } from '@/components/market/featured-shoes';
import type { MarketBrowseListing } from './browse-listings';

const id = '55fd68ca-0708-411f-b860-c7da17c2dc58';
const pink = { id, listing_type: 'collection', accepts_offers: true, colorway: 'Pink',
  primary_image_url: 'https://example.org/' + id + '/1781897495757.jpg' } as MarketBrowseListing;

function render(...listings: MarketBrowseListing[]) {
  vi.stubGlobal('React', React);
  try { return renderToStaticMarkup(React.createElement(FeaturedShoes, { listings })); }
  finally { vi.unstubAllGlobals(); }
}

it('links once to the exact listing without changing the grid', () => {
  const result = render(pink, pink);
  expect(result.split('href="/market/listing/' + id + '"')).toHaveLength(2);
  expect(result).toContain('Cronin Combat Speed');
});
it('omits absent, private, closed, unreviewed and changed pairs', () => {
  expect(render()).toBe('');
  expect(render({ ...pink, listing_type: 'vault' }, { ...pink, id: 'other' })).toBe('');
  for (const change of [{ accepts_offers: false }, { primary_image_url: null },
    { primary_image_url: 'other.jpg' }, { display_cover_url: '/new.jpg' }, { colorway: 'Red' }]) {
    expect(render({ ...pink, ...change })).toBe('');
  }
});
