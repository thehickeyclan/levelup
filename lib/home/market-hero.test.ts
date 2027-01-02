import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { fetchStorefront } from './fetch-storefront';
vi.mock('./fetch-storefront', () => ({ fetchStorefront: vi.fn() }));
import { MarketHome } from '@/components/home/market-home';
import { CoachesLanding } from '@/components/coaches/coaches-landing';
import { fetchLandingContent } from './fetch-home-reviews';

vi.mock('./fetch-home-reviews', () => ({ fetchLandingContent: vi.fn() }));
vi.mock('@/components/home/parent-reviews-carousel', () => ({ ParentReviewsCarousel: () => null }));
const pair = { id: 'pair-1', image: '/shoe.jpg', name: 'Nike Tawa', size: '9M', label: '$95' };

async function renderPage(home: boolean, shoes: typeof pair[]) {
  if (home) vi.mocked(fetchStorefront).mockResolvedValueOnce({ brands: [], featured: shoes, latest: [] });
  else vi.mocked(fetchLandingContent).mockResolvedValueOnce({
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

  it('places one direct, untracked free profile link below Training', async () => {
    const html = await renderPage(true, [pair]);
    const destination = 'https://www.recruitwrestlers.com/create-profile';
    expect(html.split(destination)).toHaveLength(2);
    expect(html).toContain('href="' + destination + '"');
    expect(html.toLowerCase()).toContain('referrerpolicy="no-referrer"');
    expect(html.indexOf(destination)).toBeGreaterThan(html.indexOf('/signup/coach'));
    expect(html.replace(/<[^>]*>/g, '')).toContain('Get recruited. Claim your free wrestler profile.');
  });

  it('still offers shopping, listing and training without an inventory response', async () => {
    const page = await renderPage(true, []);
    expect(page).toContain('href="/market"');
    expect(page).toContain('href="/market/listing/new"');
    expect(page).toContain('href="/training?tab=coaches"');
    expect(page).not.toContain('Featured pairs');
  });

  it('shows actions before photos on mobile to keep them reachable in short viewports and keeps sizing in Market', async () => {
    const page = await renderPage(true, [pair]);
    expect(page).not.toContain('name="size"');
    expect(page).not.toContain('All shoe sizes');
    expect(page).toContain('href="/market"');
    expect(page).toContain('href="/market/listing/new"');
    expect(page.indexOf('Shop shoes')).toBeLessThan(page.indexOf('/market/listing/pair-1'));
    expect(page).not.toContain('data-guild-hero');
  });

  it('shows real coach links after shopping, with a live count and public browsing for guests', async () => {
    const coaches = ['a', 'b', 'c'].map(id => ({ id, first_name: 'Coach', last_name: id, school: null, photo_url: '/coach.jpg' }));
    for (const guest of [true, false]) {
      vi.mocked(fetchStorefront).mockResolvedValueOnce({ brands: [], featured: [], latest: [pair] });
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
    expect(page).toContain('Your coaching business.');
    expect(page).toContain('On your terms.');
    expect(page).toContain('guild-shirts-huddle.png');
    expect(page).toContain('Families can book through your link while Guild reviews');
    expect(page).not.toMatch(/What would a session pay|Get the iPhone app|href="\/market"|type="number"/);
    const [today, future] = page.split('id="plans"');
    expect(today).toContain('you keep 85% and Guild takes 15%');
    expect(today).toContain('href="/signup/coach"');
    expect(today).toContain('Create coach account');
    expect(today).not.toMatch(/zero commission|free until|\$20|\$49/i);
    const plans = future.split('</section>')[0].replace(/<[^>]*>/g, '');
    expect(plans).toContain('Coming soon · Not active');
    expect(plans).toContain('Existing fees and terms still apply to all bookings');
    expect(plans).toContain('Solo$20/month');
    expect(plans).toContain('Club$49/month');
    expect(plans).toContain('free until your first paid booking. Pause anytime.');
    expect(plans).toContain('parents will pay coaches directly through Stripe');
    expect(plans).toContain('zero commission on coaching sessions');
    expect(plans).toContain('Standard Stripe processing fees apply');
    expect(future.split('</section>')[0]).not.toMatch(/<button|<form|href="(?!\/coach-agreement)/);
  });
});
