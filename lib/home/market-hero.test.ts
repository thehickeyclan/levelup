import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { MarketHome } from '@/components/home/market-home';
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
  const Page = home ? MarketHome : CoachesLanding;
  return renderToStaticMarkup(await Page({ tenant: 'guild' }));
}

describe('Guild homepage', () => {
  beforeAll(() => vi.stubGlobal('React', React));
  afterAll(() => vi.unstubAllGlobals());

  it('puts current pairs ahead of coaching and links directly to the listing', async () => {
    const page = await renderPage(true, [pair]);
    expect(page.match(/<h1\b/g)).toHaveLength(1);
    expect(page).toContain('href="/market/listing/pair-1"');
    expect(page).toContain('href="/signup/coach"');
    expect(page.indexOf('/market/listing/pair-1')).toBeLessThan(page.indexOf('/signup/coach'));
  });

  it('still offers shopping, listing and training without an inventory response', async () => {
    const page = await renderPage(true, []);
    expect(page).toContain('href="/market"');
    expect(page).toContain('href="/market/listing/new"');
    expect(page).toContain('href="/training?tab=coaches"');
    expect(page).not.toContain('Featured pairs');
  });

  it('shows photos before actions on mobile and keeps sizing in Market', async () => {
    const page = await renderPage(true, [pair]);
    expect(page).not.toContain('name="size"');
    expect(page).not.toContain('All shoe sizes');
    expect(page).toContain('href="/market"');
    expect(page).toContain('href="/market/listing/new"');
    expect(page.indexOf('/market/listing/pair-1')).toBeLessThan(page.indexOf('Shop shoes'));
    expect(page).not.toContain('data-guild-hero');
  });

  it('shows real coach links after shopping, with a live count and public browsing for guests', async () => {
    const coaches = ['a', 'b', 'c'].map(id => ({ id, first_name: 'Coach', last_name: id, school: null, photo_url: '/coach.jpg' }));
    for (const guest of [true, false]) {
      vi.mocked(fetchLandingContent).mockResolvedValueOnce({
        reviews: [], stats: { coachCount: 0, sessionCount: 0 }, shoes: [pair],
      });
      const html = renderToStaticMarkup(await MarketHome({
        tenant: 'guild', preview: Promise.resolve({ coaches, total: 12 }), guest,
      }));
      expect(html.indexOf('Shop shoes')).toBeLessThan(html.indexOf('id="training-heading"'));
      expect(html.match(/href="\/athlete\//g)).toHaveLength(3);
      expect(html).toContain('href="/training?tab=sessions"');
      expect(html).toContain('See all 12 coaches');
      expect(html).not.toContain('/signup?redirect=%2Ftraining%3Ftab%3Dcoaches');
    }
  });

  it('keeps the dedicated coaches page focused on training', async () => {
    const page = await renderPage(false, []);
    expect(page.match(/<h1\b/g)).toHaveLength(1);
    expect(page).toContain('Your schedule.');
    expect(page).toContain('Directory listing is reviewed separately');
    expect(page).not.toContain('before taking paid bookings');
    expect(page).not.toContain('id="market-heading"');
    expect(page).toContain('href="/market"');
  });
});
