import { afterEach, describe, expect, it, vi } from 'vitest';
import { checkHandle, storefrontPath } from '@/apps/mobile/lib/storefront-handle';
import { sellerFallbackDisplayName, getSellerProfile } from './seller';
import { changeHandle, reviewHandle, handleDb } from './storefront-handles';
import { GET } from '@/app/(market)/market/s/[handle]/route';
import { marketServer, requireMarketUser } from './auth';
import { POST } from '@/app/api/market/handle/route';
import { POST as moderate, GET as queue } from '@/app/api/admin/market/handles/route';
import { requireAdminApi } from '@/lib/admin-api-auth';

vi.mock('server-only', () => ({}));
vi.mock('./auth', () => ({ marketServer: vi.fn(), requireMarketUser: vi.fn() }));
vi.mock('@/lib/admin-api-auth', () => ({ requireAdminApi: vi.fn() }));
vi.mock('@/config/tenants', () => ({ getTenantFromRequestHeaders: () => ({ slug: 'guild' }) }));
const seller = '00000000-0000-4000-8000-000000000001';
const requestId = '00000000-0000-4000-8000-000000000002';
const admin = '00000000-0000-4000-8000-000000000003';
const ok = (data: unknown) => ({ data, error: null });
function database(...responses: unknown[]) {
  const calls: unknown[][] = [];
  const builder: any = { then: (resolve: Function) => resolve(responses.shift()) };
  for (const k of [
    'from',
    'select',
    'in',
    'single',
    'not',
    'neq',
    'is',
    'eq',
    'gte',
    'limit',
    'maybeSingle',
    'insert',
    'update',
    'order',
  ]) {
    builder[k] = (...args: unknown[]) => {
      calls.push([k, ...args]);
      return builder;
    };
  }
  return { db: builder, calls };
}
const post = (body: unknown) =>
  new Request('https://www.wrestlingguild.com/api/market/handle', {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json' },
  });
afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});
describe('Market storefront identity', () => {
  it('keeps generated names stable without onboarding or lookup', async () => {
    expect(sellerFallbackDisplayName(seller)).toBe('@BoldBison94685');
    expect((await getSellerProfile('guild', seller)).displayName).toBe('@BoldBison94685');
    expect(storefrontPath(seller)).toBe('/market/seller/' + seller);
  });
  it('normalizes only ASCII nicknames and protects platform, brand and generated names', () => {
    expect(checkHandle(' @Pivot_Room ').handle).toBe('pivot_room');
    for (const n of ['mattempo', 'pivot_room', 'scramble24', 'ironarchive'])
      expect(checkHandle(n).error, n).toBeNull();
    for (const n of [
      null,
      1234,
      'ab',
      'ab__cd',
      'aaaa_',
      '@1alex',
      'a/bc',
      'x'.repeat(21),
      'King',
      '👟mat',
      'u ser',
      'steelWolf12345',
      'SteelWolf1234o',
      'steel_wolf',
      'GUILd_Staff',
      'gu1ld',
      'gui1d',
      'officia1',
      'gu1ld_help',
      'supp0rt',
      'ASICSStore',
      'verified',
      'verlfled',
      'ver1fy',
      'st33iwolf',
      'se11er',
      'admin',
      'a_d_m_i_n',
      'shirt@foo.com',
      '919_339_8715',
      'cell12345',
      'nudes',
      's_e_x',
      'f_u_c_k',
      'nazi',
      'stripe',
      'official_team',
    ])
      expect(checkHandle(n).error, String(n)).toBeTruthy();
  });
  it('limits reads to active handles in the same tenant and falls back on outages', async () => {
    const { db, calls } = database(ok([{ seller_id: seller, handle: 'mattempo' }]), {
      error: { code: '503' },
    });
    expect(await getSellerProfile('guild', seller, db)).toMatchObject({
      id: seller,
      handle: 'mattempo',
      displayName: '@mattempo',
      school: null,
      photoUrl: null,
    });
    const previous = calls.length;
    expect((await getSellerProfile('guild', 'bad,id', db)).handle).toBeUndefined();
    expect(calls.length).toBe(previous);
    expect(calls).toContainEqual(['eq', 'tenant_slug', 'guild']);
    expect(calls).toContainEqual(['eq', 'state', 'active']);
    expect(calls).toContainEqual(['is', 'owner.archived_at', null]);
    expect((await getSellerProfile('guild', seller, db)).displayName).toBe('@BoldBison94685');
  });
  it('requires activation, authentication and the existing admin check', async () => {
    vi.stubEnv('GUILD_MARKET_HANDLES', '0');
    expect((await POST(post({}))).status).toBe(404);
    vi.stubEnv('GUILD_MARKET_HANDLES', '1');
    vi.mocked(requireMarketUser).mockResolvedValue({ error: new Response(null, { status: 401 }) } as any);
    vi.mocked(requireAdminApi).mockResolvedValue({
      ok: false,
      response: new Response(null, { status: 403 }),
    } as any);
    expect((await POST(post({}))).status).toBe(401);
    expect((await moderate(post({}))).status).toBe(403);
    expect(marketServer).not.toHaveBeenCalled();
  });
  it('binds requests to the session and handles collision without a preflight claim', async () => {
    const { db, calls } = database(ok([{ id: seller }]), ok({ state: 'conflict' }));
    vi.stubEnv('GUILD_MARKET_HANDLES', '1');
    vi.mocked(requireMarketUser).mockResolvedValue({
      user: { id: seller },
      tenant: { slug: 'guild' },
    } as any);
    vi.mocked(marketServer).mockReturnValue(db);
    const res = await POST(
      post({
        action: 'request',
        handle: 'PIVOT_room',
        seller_id: admin,
        state: 'active',
        tenant_slug: 'other',
      }),
    );
    expect(res.status).toBe(409);
    expect(calls).toContainEqual([
      'insert',
      { seller_id: seller, tenant_slug: 'guild', handle: 'pivot_room' },
    ]);
  });
  it('prevents private-only requests, excessive submissions and cross-account changes', async () => {
    const { db, calls } = database(ok([]), ok([{}]), { error: { code: 'GM429' } }, ok(null));
    const cmd = { action: 'request', handle: 'mattempo' };
    expect((await changeHandle(db, 'guild', seller, cmd)).status).toBe(403);
    expect((await changeHandle(db, 'guild', seller, cmd)).status).toBe(429);
    expect((await changeHandle(db, 'guild', seller, { action: 'cancel', id: requestId })).status).toBe(
      409,
    );
    expect(calls.slice(-6)).toContainEqual(['eq', 'seller_id', seller]);
    expect(calls.slice(-6)).toContainEqual(['eq', 'state', 'pending']);
    expect(calls.filter((c) => c[0] === 'insert')).toHaveLength(1);
  });
  it('refuses self-approval, stale approvals and disallowed names', async () => {
    const row = { state: 'pending', handle: 'mattempo', seller_id: seller };
    const { db, calls } = database(
      ok(row),
      ok({ ...row, state: 'declined' }),
      ok({ ...row, handle: 'guildstaff' }),
      ok(row),
      ok([{}]),
      ok({ id: requestId }),
    );
    const cmd = { action: 'approve', id: requestId };
    expect((await reviewHandle(db, 'guild', seller, cmd)).status).toBe(403);
    expect((await reviewHandle(db, 'guild', admin, cmd)).status).toBe(409);
    expect((await reviewHandle(db, 'guild', admin, cmd)).status).toBe(409);
    expect((await reviewHandle(db, 'guild', admin, cmd)).status).toBe(200);
    expect(calls.filter((c) => c[0] === 'update')).toEqual([
      ['update', { state: 'active', reviewed_by: admin }],
    ]);
    expect(calls).toContainEqual(['in', 'state', ['pending']]);
    expect(calls).toContainEqual(['eq', 'seller_id', seller]);
  });
  it('rejects a locked or out-of-stock storefront and checks for public inventory', async () => {
    const { db, calls } = database(ok([{ market_listing_sizes: [{ quantity: 0 }] }]));
    expect(
      (await changeHandle(db, 'guild', seller, { action: 'request', handle: 'pivot_room' })).status,
    ).toBe(403);
    expect(calls).toContainEqual(['is', 'locked_buyer_id', null]);
    expect(calls).toContainEqual(['eq', 'status', 'active']);
    expect(calls.some((c) => c[0] === 'insert')).toBe(false);
  });
  it('freezes edits on rollback while preserving existing short links and default-off behavior', async () => {
    const get = () =>
      GET(new Request('https://www.wrestlingguild.com/market/s/pivot_room'), {
        params: Promise.resolve({ handle: 'pivot_room' }),
      });
    vi.stubEnv('GUILD_MARKET_HANDLES', undefined);
    expect((await get()).status).toBe(404);
    expect(marketServer).not.toHaveBeenCalled();
    vi.stubEnv('GUILD_MARKET_HANDLES', 'readonly');
    expect((await POST(post({}))).status).toBe(404);
    expect((await moderate(post({}))).status).toBe(404);
    expect(requireMarketUser).not.toHaveBeenCalled();
    expect(requireAdminApi).not.toHaveBeenCalled();
    vi.mocked(marketServer).mockReturnValue(database(ok({ seller_id: seller })).db);
    expect((await get()).headers.get('location')).toBe('/market/seller/' + seller);
  });
  it('keeps optional name lookup failures out of checkout and rejects unknown tenants', async () => {
    vi.stubEnv('GUILD_MARKET_HANDLES', '1');
    expect(handleDb('other')).toBeUndefined();
    expect(marketServer).not.toHaveBeenCalled();
    vi.mocked(marketServer).mockImplementation(() => {
      throw Error('unavailable');
    });
    expect((await getSellerProfile('guild', seller, handleDb('guild'))).displayName).toBe(
      '@BoldBison94685',
    );
  });
  it('restricts moderation to explicitly listed active admins in Guild', async () => {
    vi.stubEnv('GUILD_MARKET_HANDLES', '1');
    vi.stubEnv('GUILD_MARKET_HANDLE_REVIEWERS', '');
    const req = new Request('https://www.wrestlingguild.com/api/admin/market/handles');
    const identity = { ok: true as const, tenantSlug: 'guild', userId: admin };
    vi.mocked(requireAdminApi).mockResolvedValue(identity);
    expect((await queue(req)).status).toBe(403);
    vi.stubEnv('GUILD_MARKET_HANDLE_REVIEWERS', admin);
    vi.mocked(requireAdminApi).mockResolvedValueOnce({ ...identity, tenantSlug: 'different' });
    expect((await moderate(post({ id: requestId, action: 'approve' }))).status).toBe(403);
    expect(marketServer).not.toHaveBeenCalled();
    const { db, calls } = database(
      ok(null),
      ok({ id: admin }),
      ok([
        {
          id: requestId,
          seller_id: seller,
          handle: 'pivotroom',
          state: 'pending',
          owner: { id: seller },
        },
      ]),
    );
    vi.mocked(marketServer).mockReturnValue(db);
    expect((await queue(req)).status).toBe(403);
    const r = await queue(req);
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toContain('no-store');
    expect((await r.json()).rows[0]).not.toHaveProperty('owner');
    expect(calls).toContainEqual(['eq', 'role', 'admin']);
    expect(calls).toContainEqual(['is', 'archived_at', null]);
    expect(calls).toContainEqual(['is', 'owner.archived_at', null]);
    expect(calls).toContainEqual(['eq', 'tenant_slug', 'guild']);
  });
  it('allows only authorized takedowns during a freeze even across concurrent retirement', async () => {
    vi.stubEnv('GUILD_MARKET_HANDLES', 'readonly');
    vi.stubEnv('GUILD_MARKET_HANDLE_REVIEWERS', admin);
    vi.mocked(requireAdminApi).mockResolvedValue({ ok: true, tenantSlug: 'guild', userId: admin });
    const { db, calls } = database(
      ok({ id: admin }),
      ok({ seller_id: seller, state: 'active', handle: 'pivotroom' }),
      ok({ id: requestId }),
    );
    vi.mocked(marketServer).mockReturnValue(db);
    expect((await moderate(post({ id: requestId, action: 'approve' }))).status).toBe(404);
    expect((await moderate(post({ id: requestId, action: 'block' }))).status).toBe(200);
    expect(calls).toContainEqual(['in', 'state', ['active', 'retired']]);
    expect(calls).toContainEqual(['eq', 'seller_id', seller]);
    expect(calls).toContainEqual(['update', { state: 'blocked', reviewed_by: admin }]);
  });
  it('fails closed when eligibility changes at commit, or insert status is missing', async () => {
    const { db } = database(
      ok([{}]),
      { error: { code: 'GM403' } },
      ok([{}]),
      ok(null),
      ok([{}]),
      ok({ state: 'pending' }),
    );
    const cmd = { action: 'request', handle: 'gritline' };
    for (const status of [403, 503, 201])
      expect((await changeHandle(db, 'guild', seller, cmd)).status).toBe(status);
  });
  it('returns a retryable conflict instead of retrying stale claims or reviews automatically', async () => {
    for (const code of ['55P03', '40P01', '40001']) {
      const conflict = { error: { code } };
      const { db, calls } = database(
        ok([{}]),
        conflict,
        ok({ seller_id: seller, state: 'pending', handle: 'pivotroom' }),
        ok([{}]),
        conflict,
      );
      expect(
        (await changeHandle(db, 'guild', seller, { action: 'request', handle: 'pivotroom' })).status,
      ).toBe(409);
      expect((await reviewHandle(db, 'guild', admin, { action: 'approve', id: requestId })).status).toBe(
        409,
      );
      expect(calls.filter((c) => c[0] === 'update')).toHaveLength(1);
      expect(calls.filter((c) => c[0] === 'insert')).toHaveLength(1);
    }
  });
  it('redirects approved and retired links only to a fixed ID route with no external inputs', async () => {
    vi.stubEnv('GUILD_MARKET_HANDLES', '1');
    const { db, calls } = database(
      ok({ seller_id: seller }),
      ok(null),
      ok({ seller_id: '//example.com' }),
    );
    vi.mocked(marketServer).mockReturnValue(db);
    const get = () =>
      GET(new Request('https://www.wrestlingguild.com/market/s/MatTempo?next=bad'), {
        params: Promise.resolve({ handle: 'MatTempo' }),
      });
    const r = await get();
    expect(r.status).toBe(307);
    expect(r.headers.get('location')).toBe('/market/seller/' + seller);
    expect(calls).toContainEqual(['in', 'state', ['active', 'retired']]);
    expect(calls).toContainEqual(['eq', 'handle', 'mattempo']);
    expect(calls).toContainEqual(['is', 'owner.archived_at', null]);
    expect((await get()).status).toBe(404);
    expect((await get()).status).toBe(404);
  });
});
