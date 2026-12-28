import { expect, it, vi } from 'vitest';
import { POST } from '@/app/api/market/collector/story/route';
const target = '11111111-2222-4444-9999-123456789abc';
const other = '22222222-5555-4444-9999-123456789abc';

vi.mock('@/lib/market/auth', () => ({
  requireMarketUser: async () => ({ user: { id: 'self' }, tenant: { slug: 'guild' } }),
  marketServer: () => ({
    from(table: string) {
      expect(table).toBe('market_collector');
      const filters: Record<string, string> = {};
      return {
        select() {
          return this;
        },
        eq(k: string, v: string) {
          filters[k] = v;
          return this;
        },
        in(k: string, ids: string[]) {
          expect(filters).toEqual({ owner_id: 'self', tenant_slug: 'guild', kind: 'want' });
          expect(k).toBe('id');
          return {
            data: ids.includes(target)
              ? [{ id: target, details: { brand: 'ASICS', model: 'EX EO', size: 9, budget: 149 } }]
              : [],
          };
        },
      };
    },
  }),
}));
const run = (...ids: string[]) =>
  POST(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ ids }) }));
it('fails closed if a private or foreign record is mixed in', async () => {
  expect((await run(target, other)).status).toBe(409);
  expect((await run('invalid')).status).toBe(400);
});
it('renders the selected Wanted shoe as an uncached 9 by 16 PNG', async () => {
  const r = await run(target);
  expect(r.headers.get('Cache-Control')).toContain('no-store');
  const result = await r.json();
  expect(Object.keys(result)).toEqual(['png']);
  const bytes = Buffer.from(result.png, 'base64');
  expect(bytes.subarray(1, 4).toString()).toBe('PNG');
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([1080, 1920]);
});
