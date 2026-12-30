import { AsyncLocalStorage } from 'node:async_hooks';
import { NextRequest } from 'next/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GET as profile } from '@/app/api/market/sellers/[id]/route';

// Exercise the real Next route, optionalMarketUser, tenant resolver, seller alias
// lookup and editorState. Only the Next request-context and external I/O boundaries
// are faked. No network, env credentials, real accounts, or deployment settings.
const context = new AsyncLocalStorage<NextRequest>();
const sellers = [
  { id: '00000000-0000-4000-8000-000000000051', handle: 'fixturealpha', pending: 'alphaprivate', pair: 'pair-alpha', slot: 1, value: 5100 },
  { id: '00000000-0000-4000-8000-000000000052', handle: 'fixturebravo', pending: 'bravoprivate', pair: 'pair-bravo', slot: 3, value: 9200 },
];
const [alpha, bravo] = sellers;
const sessions = new Map([['fixture-session-alpha', alpha.id], ['fixture-session-bravo', bravo.id]]);
const getRequest = () => {
  const req = context.getStore();
  if (!req) throw new Error('Missing isolated request context');
  return req;
};
vi.mock('server-only', () => ({}));
vi.mock('next/headers', () => ({ headers: async () => getRequest().headers }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async (tenant: string) => {
    expect(tenant).toBe('guild');
    // Unique cookie/bearer context per request, not a mutable global user mock.
    const req = getRequest();
    const token = req.cookies.get('fixture-session')?.value ?? req.headers.get('authorization')?.replace(/^Bearer /, '');
    const viewer = sessions.get(token ?? '') ?? null;
    return client(viewer);
  },
}));
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: (tenant: string) => { expect(tenant).toBe('guild'); return client(null, true); },
}));
vi.mock('./seller-reputation', () => ({ fetchMarketSellerSoldHistory: async () => [] }));
vi.mock('./seller-inventory', () => ({
  fetchSellerActiveInventory: async (_db: unknown, id: string, tenant: string) => {
    expect(tenant).toBe('guild');
    return { forSale: [{ id: sellers.find(s => s.id === id)!.pair }], trading: [], collection: [] };
  },
}));
vi.mock('./collection-valuation', () => ({
  fetchCollectionValuation: async (db: { viewer: string | null; admin: boolean }, id: string, tenant: string) => {
    expect(tenant).toBe('guild');
    expect(db.admin).toBe(false);
    expect(db.viewer).toBe(id);
    return { fixtureValueCents: sellers.find(s => s.id === id)!.value };
  },
}));

type Row = Record<string, unknown>;
function client(viewer: string | null, admin = false) {
  const tables: Record<string, Row[]> = {
    market_storefront_handles: sellers.flatMap(s => [
      { id: `${s.pair}-active`, seller_id: s.id, tenant_slug: 'guild', handle: s.handle, state: 'active', owner: { id: s.id, archived_at: null } },
      { id: `${s.pair}-pending`, seller_id: s.id, tenant_slug: 'guild', handle: s.pending, state: 'pending', owner: { id: s.id, archived_at: null } },
    ]),
    market_collector: sellers.map(s => ({ owner_id: s.id, tenant_slug: 'guild', kind: 'pin', key: String(s.slot), details: { listing: s.pair } })),
    market_orders: [], market_seller_reviews: [],
    market_seller_follows: [{ id: 'follow-fixture', follower_id: bravo.id, seller_id: alpha.id }],
  };
  const field = (row: Row, key: string) => key.split('.').reduce<unknown>((v, k) => (v as Row | undefined)?.[k], row);
  return {
    viewer, admin,
    auth: { getUser: async () => ({ data: { user: viewer ? { id: viewer } : null } }) },
    from(table: string) {
      if (!(table in tables)) throw new Error(`Unexpected fixture table ${table}`);
      const filters: ((r: Row) => boolean)[] = [];
      let single = false, limit = Infinity;
      const query = {
        select: (..._args: unknown[]) => query,
        order: (..._args: unknown[]) => query,
        limit: (n: number) => { limit = n; return query; },
        eq: (k: string, v: unknown) => { filters.push(r => field(r, k) === v); return query; },
        is: (k: string, v: unknown) => { filters.push(r => field(r, k) === v); return query; },
        in: (k: string, v: unknown[]) => { filters.push(r => v.includes(field(r, k))); return query; },
        neq: (k: string, v: unknown) => { filters.push(r => field(r, k) !== v); return query; },
        maybeSingle: () => { single = true; return query; },
        then: (resolve: (result: unknown) => unknown) => {
          const rows = tables[table].filter(r => filters.every(f => f(r))).slice(0, limit);
          return Promise.resolve().then(() => resolve({ data: single ? rows[0] ?? null : rows, count: rows.length, error: null }));
        },
      };
      return query;
    },
  };
}

type Session = 'alpha' | 'bravo' | 'guest';
type Result = { status: number; cacheControl: string | null; body: Record<string, any> };
const requestFor = (id: string, session: Session, bearer = false) => {
  const headers = new Headers({ 'x-tenant-slug': 'guild' });
  if (session !== 'guest') headers.set(bearer ? 'authorization' : 'cookie', bearer ? `Bearer fixture-session-${session}` : `fixture-session=fixture-session-${session}`);
  return new NextRequest(`https://storefront-cache.fixture.invalid/api/market/sellers/${id}`, { headers });
};
const dispatch = async (req: NextRequest): Promise<Result> => context.run(req, async () => {
  const response = await profile(req, { params: Promise.resolve({ id: req.nextUrl.pathname.split('/').pop()! }) });
  return { status: response.status, cacheControl: response.headers.get('cache-control'), body: await response.json() };
});

// Deliberately shared URL-only cache. It must never store a personalized reply.
// This models the HTTP cache contract, not a live Next/Vercel edge cache.
function sharedCache(handler: typeof dispatch) {
  const cache = new Map<string, Result>();
  let hits = 0, originCalls = 0;
  return { cache, stats: () => ({ hits, originCalls }), async get(req: NextRequest) {
    if (cache.has(req.url)) { hits++; return cache.get(req.url)!; }
    originCalls++;
    const res = await handler(req);
    if (!/(?:^|,)\s*(?:private|no-store)(?:\s*,|$)/i.test(res.cacheControl ?? '')) cache.set(req.url, res);
    return res;
  } };
}
function verify(res: Result, seller: typeof alpha, session: Session) {
  const owner = sessions.get(`fixture-session-${session}`) === seller.id;
  expect(res.status).toBe(200);
  expect(res.cacheControl).toBe('private, no-store');
  expect(res.body.seller.handle).toBe(seller.handle);
  expect(res.body.viewer.isOwnProfile).toBe(owner);
  expect(res.body.pins).toEqual([seller.pair]);
  expect(res.body.following).toBe(session === 'bravo' && seller.id === alpha.id);
  const other = seller.id === alpha.id ? bravo : alpha;
  expect(JSON.stringify(res.body)).not.toContain(other.pending);
  if (owner) {
    expect(res.body.editor.pending.handle).toBe(seller.pending);
    expect(res.body.slots).toEqual({ [seller.pair]: seller.slot });
    expect(res.body.collectionValuation).toEqual({ fixtureValueCents: seller.value });
  } else {
    expect(res.body).not.toHaveProperty('editor');
    expect(res.body).not.toHaveProperty('slots');
    expect(res.body.collectionValuation).toBeNull();
    expect(JSON.stringify(res.body)).not.toContain(seller.pending);
  }
}
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('storefront signed-in cache release gate (isolated)', () => {
  it('isolates both owners and guests across repeated and concurrent same-URL sessions', async () => {
    vi.stubEnv('GUILD_MARKET_HANDLES', '1');
    vi.stubGlobal('fetch', () => { throw new Error('Network forbidden in storefront cache fixture'); });
    const proxy = sharedCache(dispatch);
    let count = 0;
    for (const seller of sellers) {
      const own = seller === alpha ? 'alpha' : 'bravo';
      const other = own === 'alpha' ? 'bravo' : 'alpha';
      const sequence: Session[] = [own, 'guest', other, own, other, 'guest'];
      const requests = sequence.map((session, i) => requestFor(seller.id, session, i % 2 === 1));
      expect(new Set(requests.map(req => req.url)).size).toBe(1);
      for (let i = 0; i < sequence.length; i++) { verify(await proxy.get(requests[i]), seller, sequence[i]); count++; }
      const concurrent = await Promise.all(requests.map(req => proxy.get(req)));
      concurrent.forEach((res, i) => { verify(res, seller, sequence[i]); count++; });
    }
    expect(proxy.cache.size).toBe(0);
    expect(proxy.stats()).toEqual({ hits: 0, originCalls: 24 });
    console.log(`PASS ${count} same-URL cookie/bearer/guest requests; both owners, no cache hits, no cross-owner fields`);
  });
  it('detects a leak in the negative control if privacy headers are stripped', async () => {
    vi.stubEnv('GUILD_MARKET_HANDLES', '1');
    vi.stubGlobal('fetch', () => { throw new Error('Network forbidden in storefront cache fixture'); });
    const unsafe = sharedCache(async req => ({ ...await dispatch(req), cacheControl: null }));
    await unsafe.get(requestFor(alpha.id, 'alpha'));
    const leaked = await unsafe.get(requestFor(alpha.id, 'guest'));
    expect(leaked.body.viewer.isOwnProfile).toBe(true);
    expect(leaked.body.editor.pending.handle).toBe(alpha.pending);
    expect(unsafe.stats()).toEqual({ hits: 1, originCalls: 1 });
    console.log('PASS negative control detects owner data leakage without cache protection');
  });
});
