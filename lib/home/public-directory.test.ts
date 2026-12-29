import { describe, expect, it } from 'vitest';
import { directoryLocations, directoryResults, sessionsPath } from '@/apps/mobile/lib/training-directory';
import { openSlots } from './public-directory';

const now = Date.parse('2026-12-28T12:00Z');
const next = '2026-12-29T12:00Z';
const slot = { athlete_id: 'a', parent_id: 'a', facility_id: '1', scheduled_datetime: next, status: 'scheduled',
  join_policy: 'public', seats: [{count: 0}], paid: [{count: 0}], max_participants: 2 };
const coach = { id: 'a', first_name: 'Alex', last_name: 'B', school: 'East', photo_url: null,
  average_rating: null, review_count: null, next, venues: [{id: '1', name: 'South', next}, {id: '2', name: 'North', next: null}] };
const second = { ...coach, id: 'b', last_name: 'A', next: null, venues: [] };

describe('guest training', () => {
  it('groups case variants in the picker without borrowing availability or changing session locations', () => {
    const other = { ...second, next, venues: [{id: '3', name: ' NORTH ', next}] };
    const coaches = [coach, other];
    const locations = directoryLocations(coaches);
    expect(locations.map(([key]) => key)).toEqual(['north', 'south']);
    const north = locations[0][1].ids;
    expect(directoryResults(coaches, '', north, false, 'name')).toHaveLength(2);
    const open = directoryResults(coaches, '', north, true, 'soonest');
    expect(open.map(c => c.id)).toEqual(['b']);
    expect(sessionsPath(open[0])).toBe('/training?tab=sessions&coach=b&location=3');
  });
  it('excludes full, invite-only, unpaid, past and distant sessions', () => {
    const blocked = [{ seats: [{count: 2}] }, { join_policy: 'invite_only' }, { parent_id: 'family' },
      { status: 'cancelled' }, { scheduled_datetime: '2026-12-28T11:00Z' }, { scheduled_datetime: '2027-01-15T12:00Z' }];
    expect(openSlots([slot, ...blocked.map(b => ({...slot, ...b}))], now)).toEqual([slot]);
    expect(openSlots([{ ...slot, parent_id: 'family', paid: [{count: 1}] }], now)).toHaveLength(1);
  });
  it('ties a vacancy to the correct gym even for a coach working at two', () => {
    expect(directoryResults([coach], '', '2', true, 'soonest')).toHaveLength(0);
    expect(directoryResults([coach], 'north', '', true, 'soonest')).toHaveLength(0);
    expect(sessionsPath(directoryResults([coach], 'south', '', true, 'soonest')[0])).toBe('/training?tab=sessions&coach=a&location=1');
  });
  it('keeps coaches without open sessions discoverable', () => {
    expect(directoryResults([second, coach], '', '', false, 'soonest').map(c => c.id)).toEqual(['a', 'b']);
    expect(directoryResults([coach, second], '', '', false, 'name').map(c => c.id)).toEqual(['b', 'a']);
  });
});
