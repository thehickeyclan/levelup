import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CoachesLanding } from '@/components/coaches/coaches-landing';
import { fetchLandingContent } from './fetch-home-reviews';

vi.mock('./fetch-home-reviews', () => ({ fetchLandingContent: vi.fn() }));
vi.mock('@/components/home/parent-reviews-carousel', () => ({ ParentReviewsCarousel: () => null }));
vi.mock('@/components/coaches/earnings-preview', () => ({ EarningsPreview: () => null }));
vi.mock('qrcode', () => ({ default: { toDataURL: async () => 'data:image/png;base64,AAAA' } }));

const pair = { id: 'pair-1', image: '/shoe.jpg', name: 'Nike Tawa', size: '9M', label: '$95' };

async function renderPage(home: boolean, shoes: typeof pair[]) {
  vi.mocked(fetchLandingContent).mockResolvedValueOnce({
    reviews: [], stats: { coachCount: 0, sessionCount: 0 }, shoes,
  });
  return renderToStaticMarkup(await CoachesLanding({ tenant: 'guild', home }));
}

describe('Guild homepage', () => {
  beforeAll(() => vi.stubGlobal('React', React));
  afterAll(() => vi.unstubAllGlobals());

  it('puts current pairs ahead of coaching and links directly to the listing', async () => {
    const page = await renderPage(true, [pair]);
    expect(page.match(/<h1\b/g)).toHaveLength(1);
    expect(page).toContain('href="/market/listing/pair-1"');
    expect(page).toContain('href="/signup/coach"');
    expect(page.indexOf('/market/listing/pair-1')).toBeLessThan(page.indexOf('data-guild-hero'));
  });

  it('still offers shopping, listing and training without an inventory response', async () => {
    const page = await renderPage(true, []);
    expect(page).toContain('href="/market"');
    expect(page).toContain('href="/market/listing/new"');
    expect(page).toContain('href="/training?tab=coaches"');
    expect(page).not.toContain('Featured pairs');
  });

  it('keeps the dedicated coaches page focused on training', async () => {
    const page = await renderPage(false, []);
    expect(page.match(/<h1\b/g)).toHaveLength(1);
    expect(page).toContain('Your schedule.');
    expect(page).not.toContain('id="market-heading"');
    expect(page).toContain('href="/market"');
  });
});
