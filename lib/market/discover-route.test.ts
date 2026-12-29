import { it, expect, vi, afterEach } from 'vitest';
import { GET } from '@/app/api/market/discover/route';

// Next resolves this marker at bundle time. The test runs the server route directly in Node.
vi.mock('server-only', () => ({}));
const { lookup, hydrate, miss } = vi.hoisted(() => ({ lookup: vi.fn(), hydrate: vi.fn(), miss: vi.fn() }));
vi.mock('@/lib/market/browse-listings', () => ({ fetchMarketBrowseListings: hydrate }));
vi.mock('@/lib/market/auth', () => ({
  optionalMarketUser: async () => ({ tenant: { slug: 'guild' }, user: { id: 'viewer' }, db: {} }),
  marketServer: () => ({
    from: () => ({
      select() {
        return this;
      },
      eq() {
        return this;
      },
      or() {
        return this;
      },
      ilike() {
        return this;
      },
      order() {
        return this;
      },
      range: lookup,
      upsert: miss,
    }),
  }),
}));
const search = () => GET(new Request('https://example.test/api/market/discover?q=sample'));
afterEach(() => {
  vi.restoreAllMocks();
});
it.each(['stock', 'listings'])(
  'returns a retryable error with no private payload on %s failure',
  async (stage) => {
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    lookup.mockResolvedValueOnce(
      stage === 'stock' ? { error: { message: 'sensitive' } } : { data: [{ id: 'test' }] },
    );
    if (stage === 'listings') hydrate.mockRejectedValueOnce(Error('sensitive'));
    const res = await search();
    expect(res.status).toBe(503);
    expect(res.headers.get('retry-after')).toBe('1');
    expect(log).toHaveBeenCalledWith('[market/discover] unavailable', stage);
    expect(await res.text()).not.toContain('sensitive');
    expect(miss).not.toHaveBeenCalled();
  },
);
it('keeps a genuine empty search usable even if counting fails', async () => {
  lookup.mockResolvedValueOnce({ data: [] });
  miss.mockRejectedValueOnce(Error('offline'));
  const res = await search();
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({ listings: [], more: false });
});
