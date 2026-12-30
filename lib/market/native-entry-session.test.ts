import { describe, expect, it, vi } from 'vitest';
import { createEntrySession, restoredPreview } from '../../apps/mobile/lib/entry-session';
import { coachMode, homeFor, loginDestination, MARKET_HOME, COACH_HOME } from '../../apps/mobile/lib/entry-route';
import { listingReturn } from '../../apps/mobile/lib/market-intent';
import { coachReturn } from '../../apps/mobile/lib/booking-intent';
import { readFileSync } from 'node:fs';

const owner = (id: string) => ({ user: { id } });
function defer<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(ok => { resolve = ok; });
  return { promise, resolve };
}
const source = (p: string) => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

describe('native entry identity isolation', () => {
  it('cold session waits for actual role, then coach Home; guest signout clears it', async () => {
    const role = defer<string>();
    const state = createEntrySession(() => role.promise, vi.fn());
    const pending = state.accept(owner('coach'));
    expect(state.current()).toMatchObject({ role: null, loading: true });
    role.resolve('coach');
    expect(await pending).toBe('coach');
    expect(homeFor(!state.current().loading, true, coachMode(state.current().role, false, false, false))).toBe(COACH_HOME);
    await state.accept(null);
    expect(state.current()).toEqual({ session: null, role: null, loading: false });
  });
  it('late coach lookup cannot overwrite another signed-in family or signed-out guest', async () => {
    const coach = defer<string>();
    const state = createEntrySession(id => id === 'coach' ? coach.promise : Promise.resolve('parent'), vi.fn());
    const stale = state.accept(owner('coach'));
    expect(await state.accept(owner('family'))).toBe('parent');
    coach.resolve('coach');
    expect(await stale).toBeNull();
    expect(state.current()).toMatchObject({ session: owner('family'), role: 'parent', loading: false });
    await state.accept(null);
    expect(state.current().role).toBeNull();
  });
  it('deduplicates event and explicit login lookup; token refresh does not reset navigation state', async () => {
    const role = defer<string>();
    const read = vi.fn(() => role.promise);
    const state = createEntrySession(read, vi.fn());
    const event = state.accept(owner('family'));
    const login = state.accept(owner('family'), true);
    expect(event).toBe(login);
    role.resolve('parent');
    expect(await login).toBe('parent');
    await state.accept(owner('family'));
    expect(read).toHaveBeenCalledTimes(1);
    expect(state.current().loading).toBe(false);
  });
  it('recovers from a role lookup error and permits a subsequent successful login', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce('coach');
    const state = createEntrySession(read, vi.fn());
    expect(await state.accept(owner('a'))).toBeNull();
    expect(state.current().loading).toBe(false);
    expect(await state.accept(owner('a'), true)).toBe('coach');
  });
  it('does not restore an unowned legacy, corrupt, or other-account preview', () => {
    expect(restoredPreview('1', 'family')).toBeNull();
    expect(restoredPreview('{bad', 'family')).toBeNull();
    const raw = JSON.stringify({ owner: 'coach', mode: 'parent' });
    expect(restoredPreview(raw, 'family')).toBeNull();
    expect(restoredPreview(raw, undefined)).toBeNull();
    expect(restoredPreview(raw, 'coach')).toBe('parent');
  });
  it('preserves signup and login destinations including guest fallback and explicit intents', () => {
    const id = '11111111-1111-4111-8111-111111111111';
    for (const role of ['market','parent','youth_wrestler','coach','admin',null]) {
      const effective = coachMode(role, false, false, false);
      expect(loginDestination(null, effective)).toBe(role === 'coach' || role === 'admin' ? COACH_HOME : MARKET_HOME);
      const listing = listingReturn(id, '10.5');
      const booking = coachReturn(id, 'book');
      expect(loginDestination(listing, effective)).toEqual(listing);
      expect(loginDestination(booking, effective)).toEqual(booking);
    }
    expect(source('apps/mobile/app/(auth)/signup.tsx')).toContain('router.replace(destination)');
    expect(source('apps/mobile/app/(auth)/signup.tsx')).toContain("pathname: '/(tabs)/join', params: { coach, intent, listing, size }");
    expect(source('apps/mobile/app/(auth)/login.tsx')).toContain('loginDestination(resume, coachMode(role, false, false, false))');
  });
  it('guards startup failure handling and latest stock availability boundaries', () => {
    const auth = source('apps/mobile/lib/auth.tsx');
    expect(auth).toContain('getSession().catch(() => null)');
    expect(auth).toContain('initialVersion !== eventVersion');
    const root = source('apps/mobile/app/_layout.tsx');
    expect(root).toContain('(fontsLoaded || fontError) && navReady');
    expect(root).toContain('!fontsLoaded && !fontError');
    const migration = source('supabase/migrations/20261228150000_guild_collect.sql');
    expect(migration).toContain("l.status='active' and l.locked_buyer_id is null and coalesce(cardinality(s.sizes),1)>0");
    const route = source('app/api/market/discover/route.ts');
    expect(route).toContain("q.or('swap.eq.true,buy.eq.true,offers.eq.true')");
    expect(route).toContain(".order('created_at', { ascending: false })");
    expect(route).toContain(".order('id')");
    expect(source('lib/market/browse-listings.ts')).toContain(".eq('status', 'active')");
    expect(source('apps/mobile/app/(tabs)/market.tsx')).toContain("filter === 'all' && !savedOnly ? [] : listings");
  });
});
