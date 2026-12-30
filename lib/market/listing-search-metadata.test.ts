import { expect, it, vi } from 'vitest';
import { publicPair } from './search-pairs';

const summaries = vi.hoisted(() => ({ summary: vi.fn(), links: vi.fn() }));
vi.mock('@/lib/market/public-catalog', () => ({
  listingSummary: summaries.summary,
  listingGuideLinks: summaries.links,
}));
vi.mock('@/app/(market)/market/listing/[id]/listing-detail-client', () => ({ default: () => null }));
import { generateMetadata } from '@/app/(market)/market/listing/[id]/page';

it('actual Next metadata uses the same accurately scoped title, canonical and alt across search and social', async () => {
  const id = 'synthetic-russians';
  const pair = publicPair({
    id, brand: 'Asics', model: 'Ex-Eo', sizes: [10], condition: 'good',
    listing_type: 'collection', price_cents: null, buy: false, swap: false, offers: true,
  })!;
  summaries.summary.mockResolvedValueOnce({
    pair, shipping: 0, photo: 'https://example.invalid/fixture.jpg',
    color: { family: 'blue', colorway: 'Russian Original — Royal Blue / Red / White' },
  });
  const metadata = await generateMetadata({ params: Promise.resolve({ id }) });
  expect(metadata.title).toBe('ASICS EX-EO Russians Blue wrestling shoes · Men’s 10 | Guild Market');
  expect(metadata.description).toContain('Open to offers');
  expect(metadata.description).not.toContain('$');
  expect(metadata.keywords).toEqual([]);
  expect(metadata.alternates?.canonical).toBe('https://www.wrestlingguild.com/market/listing/' + id);
  expect(metadata.openGraph).toMatchObject({
    title: metadata.title, description: metadata.description,
    images: [{ url: 'https://example.invalid/fixture.jpg', alt: 'ASICS EX-EO Russians Blue wrestling shoes, US men’s 10' }],
  });
  expect(metadata.twitter).toMatchObject({ title: metadata.title, card: 'summary_large_image' });
});

it('keeps nonpublic or missing inventory noindex and does not attach a product image', async () => {
  summaries.summary.mockResolvedValueOnce(null);
  const metadata = await generateMetadata({ params: Promise.resolve({ id: 'synthetic-private' }) });
  expect(metadata.robots).toEqual({ index: false, follow: false });
  expect(metadata.openGraph).toBeUndefined();
  expect(metadata.alternates).toBeUndefined();
});
