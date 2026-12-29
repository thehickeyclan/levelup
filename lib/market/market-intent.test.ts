import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { listingReturn, requestedSize, searchSize, selectInStock, sizeSuffix } from '@/apps/mobile/lib/market-intent';
import { inboxSections, isMarketThread } from '@/apps/mobile/lib/inbox-display';
import { guestLinks, signupFor } from '@/lib/auth/guest-navigation';
import { MarketListingCard } from '@/components/market/listing-card';
import { OfferFormClient } from '@/app/(market)/market/listing/[id]/offer/offer-form-client';
import type { MarketBrowseListing } from './browse-listings';

vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/market' }));
vi.mock('@/components/guild/message-thread', () => ({ MessageThread: () => null }));
vi.mock('@/components/market/quick-trade-listing-sheet', () => ({ QuickTradeListingSheet: () => null }));
beforeAll(() => vi.stubGlobal('React', React));
afterAll(() => vi.unstubAllGlobals());

const id = '00000000-0000-4000-8000-000000000001';
const listing = {
  id, title: 'Combat Speed 4', model: 'Combat Speed 4', brand: 'adidas', size: 8, sizes: [8, 9.5],
  priceCents: 7000, shippingCents: 1000, conditionLabel: 'New', imageUrl: '/shoe.jpg',
  listingType: 'sell', listing_type: 'sell', price_cents: 7000, primary_image_url: '/shoe.jpg',
};
const rows = listing.sizes.map(size_us => ({ size_us, quantity: 1 }));

describe('Market shopping context', () => {
  it('uses the filter before typed size and never mistakes the model for a size', () => {
    expect(searchSize('Combat Speed 4', '')).toBeNull();
    expect(searchSize('Combat Speed 4 11W', '')).toBe(9.5);
    expect(searchSize('Combat Speed 4 11W', '8')).toBe(8);
    expect(sizeSuffix(null)).toBe('');
    for (const bad of [0, 23, '8.25', ['9'], '1e1', '9&order=1']) expect(requestedSize(bad)).toBeNull();
  });
  it('takes a shopper from a result through login and signup with only the shoe and size', () => {
    const preferredSize = searchSize('11W', '');
    const html = renderToStaticMarkup(React.createElement(MarketListingCard, {
      listing: { ...listing, available_sizes: listing.sizes } as MarketBrowseListing,
      preferredSize, hearted: true, onHeartToggle: vi.fn(), open: vi.fn(),
    }));
    const path = '/market/listing/' + id;
    expect(html).toContain('href="' + path + '?size=9.5"');
    const links = guestLinks(path, new URLSearchParams('size=9.5&token=discard'));
    expect(guestLinks('/login', new URLSearchParams(links.loginHref.split('?')[1])).signupHref)
      .toBe(signupFor(path + '?size=9.5'));
    expect(listingReturn(id, '9.5')).toEqual({ pathname: '/listing/[id]', params: { id, size: '9.5' } });
    expect(listingReturn(id, '8&order=fake')?.params).toEqual({ id });
    for (const bad of ['//evil', id + '/checkout', [id], '../orders']) expect(listingReturn(bad, '9')).toBeNull();
  });
  it.each([
    ['offer?size=9.5&token=discard', 'offer?size=9.5'],
    ['offer?trade=1&size=9.5', 'offer?trade=1&size=9.5'],
    ['offer?size=8%26order%3Dfake', 'offer'],
    ['checkout?size=9.5', 'checkout?size=9.5'],
    ['checkout?size=9.5&order=existing', 'checkout?order=existing'],
  ])('preserves guest intent at the middleware entry point for %s', async (input, expected) => {
    const host = 'www.wrestlingguild.com';
    const prefix = '/market/listing/' + id + '/';
    const response = await middleware(new NextRequest('https://' + host + prefix + input, { headers: { host } }));
    const login = new URL(response.headers.get('location')!);
    expect(login.pathname).toBe('/login');
    expect(login.searchParams.get('redirect')).toBe(prefix + expected);
    expect(guestLinks(login.pathname, login.searchParams).signupHref).toBe(signupFor(prefix + expected));
  });
  it('rechecks inventory, including a sold-out match with one other size left', () => {
    expect(selectInStock(rows, '9.5')).toBe(9.5);
    expect(selectInStock(rows, null)).toBeNull();
    expect(selectInStock(rows.slice(0, 1), null)).toBe(8);
    expect(selectInStock(rows.slice(0, 1), '9.5')).toBeNull();
    expect(selectInStock([{ size_us: 9.5, quantity: 0 }], '9.5')).toBeNull();
  });
  it('renders the signed-in offer with the selected size and requires a new choice if unavailable', () => {
    const offer = (sizes: number[]) => renderToStaticMarkup(React.createElement(OfferFormClient, {
      listingId: id, listing: { ...listing, sizes }, initialSize: 9.5, currentUserId: 'buyer',
      allowsCash: true, allowsTrade: false, defaultTrade: false, pendingOffer: null, myListings: [], embedded: true,
    }));
    expect(offer([8, 9.5])).toMatch(/<option value="9.5" selected/);
    expect(offer([8])).toContain('Choose a size');
    expect(offer([8])).not.toMatch(/<option value="8" selected/);
  });
  it('filters legacy and current Market conversations without mixing training or public questions into DMs', () => {
    const threads = [{ id: 'a', thread_type: 'listing_dm' }, { id: 'b', thread_type: 'listing_qa' },
      { id: 'c', category: 'marketplace' }, { id: 'd', thread_type: 'coach_inquiry' }, { id: 'e', category: 'training' }];
    const sections = inboxSections(threads.filter(isMarketThread));
    expect(sections.map(s => [s.title, s.data.map(t => t.id)])).toEqual([
      ['Market', ['a', 'c']], ['Public questions', ['b']],
    ]);
  });
});
