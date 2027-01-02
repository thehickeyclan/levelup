import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { MarketBrowseClient } from '@/app/(market)/market/market-browse-client';

const state = vi.hoisted(() => ({ search: '', request: '', rows: undefined as unknown }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({}),
  useSearchParams: () => new URLSearchParams(state.search),
}));
vi.mock('@/apps/mobile/lib/use-stock', () => ({
  useStock: (params: string) => { state.request = params; return { rows: state.rows }; },
}));
vi.mock('@/components/market/listing-card', () => ({
  MarketListingCard: ({ listing }: { listing: { id: string } }) => '[' + listing.id + ']',
}));
vi.mock('@/components/market/market-sub-nav', () => ({ MarketSubNav: () => null }));
vi.mock('@/components/market/market-filters', () => ({ MarketFilters: () => null }));
vi.mock('@/components/market/market-stories', () => ({
  StoryRail: () => null, ShoeStory: () => null, MarketHelp: () => null, PostSheet: () => null,
}));

const pairs = [
  { id: 'sale', listing_type: 'sell', price_cents: 5000, created_at: '2027-01-01T00:00:00Z' },
  { id: 'offer', listing_type: 'sell', price_cents: null, created_at: '2027-01-03T00:00:00Z' },
  { id: 'trade', listing_type: 'trade', price_cents: null, created_at: '2027-01-02T00:00:00Z' },
].map(p => ({ ...p, brand: 'Test', model: 'Pair', size: 10 }));

function grid(signedIn: boolean, search = '', loaded = false) {
  state.search = search;
  state.rows = loaded ? pairs : undefined;
  vi.stubGlobal('React', React);
  try {
    const markup = renderToStaticMarkup(React.createElement(MarketBrowseClient, {
      signedIn, initialListings: pairs as React.ComponentProps<typeof MarketBrowseClient>['initialListings'],
    }));
    return markup.match(/\[(?:sale|trade|offer)\]/g);
  } finally { vi.unstubAllGlobals(); }
}

describe('Market grid order', () => {
  it.each([false, true])('keeps the newest pair first across discovery pages (signed in: %s)', signedIn => {
    for (const loaded of [false, true]) {
      expect(grid(signedIn, '', loaded)).toEqual(['[offer]', '[trade]', '[sale]']);
      expect(new URLSearchParams(state.request).get('type')).toBe('latest');
    }
  });
  it.each(['trade', 'buy'])('retains the explicit %s filter', type => {
    expect(grid(false, 'type=' + type)).toEqual([type === 'buy' ? '[sale]' : '[trade]']);
    expect(new URLSearchParams(state.request).get('type')).toBe(type);
  });
});
