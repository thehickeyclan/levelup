import { describe, expect, it } from 'vitest';
import { signupEligibility } from './signup-age';
import { signupAge } from '@/apps/mobile/lib/signup-age';

const now = new Date('2026-12-28T15:00:00Z');
describe('age-based signup', () => {
  it.each([undefined, {}, {month:'99',year:'2001'}, {month:'1',year:'2027'}, {month:'12',year:'2013'}, {month:'2',year:'2001',day:'31'}])('rejects missing or invalid details %j', data => {
    expect(signupEligibility('market', data, now).error).toBeTruthy();
  });
  it('does not create an independent child account', () => {
    for (const role of ['parent','market','coach','youth_wrestler']) {
      expect(signupEligibility(role,{month:'12',year:'2013',day:'29'},now).error).toBeTruthy();
    }
  });
  it('uses exact dates at 13 and 18 and does not allow a teen parent shortcut', () => {
    expect(signupAge({month:'12',year:'2013'},now)).toBe('day-needed');
    expect(signupEligibility('market',{month:'12',year:'2013',day:'28'},now).role).toBe('youth_wrestler');
    expect(signupEligibility('market',{month:'12',year:'2008',day:'29'},now).role).toBe('youth_wrestler');
    expect(signupEligibility('market',{month:'12',year:'2008',day:'28'},now).role).toBe('parent');
    expect(signupEligibility('parent',{month:'1',year:'2010'},now).error).toBeTruthy();
  });
});
