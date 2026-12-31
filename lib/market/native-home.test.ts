import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { coachMode, homeFor, loginDestination, MARKET_HOME, COACH_HOME } from '../../apps/mobile/lib/entry-route';
import { listingReturn } from '../../apps/mobile/lib/market-intent';
import { coachReturn } from '../../apps/mobile/lib/booking-intent';
import { latestPairs, marketStockType } from '../../apps/mobile/lib/market-home';

const id = '11111111-1111-4111-8111-111111111111';
const source = (name: string) => readFileSync(new URL('../../apps/mobile/' + name, import.meta.url), 'utf8');

describe('native Market home', () => {
  it('waits for restored session and always starts guests at Market, even with saved coach preview', () => {
    expect(homeFor(false, false, false)).toBeNull();
    expect(homeFor(false, true, true)).toBeNull();
    expect(homeFor(true, false, false)).toBe(MARKET_HOME);
    expect(homeFor(true, false, true)).toBe(MARKET_HOME);
  });
  it.each(['parent', 'youth_wrestler', 'market', null])('starts signed-in %s at Market', role => {
    expect(homeFor(true, true, coachMode(role, false, false, false))).toBe(MARKET_HOME);
  });
  it.each(['coach', 'admin'])('preserves business Home for %s and deliberate family preview', role => {
    expect(homeFor(true, true, coachMode(role, false, false, false))).toBe(COACH_HOME);
    expect(homeFor(true, true, coachMode(role, false, true, false))).toBe(MARKET_HOME);
    expect(homeFor(true, true, coachMode(role, false, false, true))).toBe(MARKET_HOME);
  });
  it('resumes valid listing/size or coach booking/request intents ahead of defaults', () => {
    const listing = listingReturn(id, '9.5');
    expect(loginDestination(listing, true)).toEqual({ pathname: '/listing/[id]', params: { id, size: '9.5' } });
    for (const intent of ['book', 'request']) {
      const coach = coachReturn(id, intent);
      expect(loginDestination(coach, false)).toEqual(coach);
      expect(coach).not.toBeNull();
    }
    expect(loginDestination(listingReturn('https://other.example', 9), false)).toBe(MARKET_HOME);
    expect(loginDestination(null, true)).toBe(COACH_HOME);
  });
  it('sorts real drops by listing timestamp without rewriting records or losing filters', () => {
    const pairs = [{ id: 'b', created_at: '2026-12-27T00:00:00Z' }, { id: 'c', created_at: '2026-12-29T00:00:00Z' }, { id: 'a', created_at: '2026-12-29T00:00:00Z' }];
    expect(latestPairs(pairs).map(p => p.id)).toEqual(['a', 'c', 'b']);
    expect(pairs.map(p => p.id)).toEqual(['b','c','a']);
    expect(['all','sell','trade','offer','collection','grails'].map(marketStockType)).toEqual(['latest','buy','trade','offer','collection','grails']);
  });
  it('keeps default redirects at entry/auth and never installs a foreground navigation reset', () => {
    expect(source('app/index.tsx')).toContain('homeFor(!loading, !!session, isCoachView)');
    expect(source('app/(auth)/login.tsx')).toContain('loginDestination(resume,');
    expect(source('app/_layout.tsx')).not.toMatch(/AppState|homeFor|router\.replace/);
    expect(source('app/_layout.tsx')).toContain('reduceMotionChanged');
    expect(source('app/_layout.tsx')).toContain('&& navReady');
  });
  it('retains navigation actions in the actual native source and explicit story discovery', () => {
    const market = source('app/(tabs)/market.tsx');
    for (const route of ['/my-market', '/collect', '/market-activity', '/(tabs)/inbox?filter=market', '/shoe-scan', '/market-offers']) expect(market).toContain(route);
    expect(market).toContain('Fresh drops');
    expect(market).toContain('accessibilityLabel="Search wrestling shoes"');
    expect(market).toContain('accessibilityState={{selected:filter===id}}');
    expect(market).toContain('visible={brandPicker}');
    expect(market).not.toContain('contentContainerStyle={styles.pills}');
    expect(market).toContain('minHeight: 44');
    expect(market).toContain('Watch ');
    expect(market).toContain('stock.refresh()');
    const tabs = source('app/(tabs)/_layout.tsx');
    expect(tabs).toContain('{!isCoachView && marketTab}');
    expect(tabs).toContain('{isCoachView && marketTab}');
    expect(tabs).toContain('My training, family Home tab');
    expect(tabs).toContain('Training tab');
    expect(tabs).toContain('showFloatingCart');
  });
});
