import { describe, it, expect, vi } from 'vitest';
import {
  athleteError,
  trainingPayload,
  trainingColumns,
  fromAthlete,
} from '../apps/mobile/lib/family-training';
import { signingCapacity, waiverFields, WAIVER_VERSION } from '../apps/mobile/lib/training-waiver';
import { recordWaiverAcceptance, isMinor } from './waiver';
import { familyReturn } from './family-return';
import { createFamilyCode, familyInviteKey } from './invite-parent-token';
import { resolveParentPhoneE164 } from './twilio';
import type { SupabaseClient } from '@supabase/supabase-js';

describe('Family training details', () => {
  const athlete = {
    firstName: 'Sample',
    lastName: 'Wrestler',
    age: '12',
    weightClass: '104.5',
    skillLevel: 'beginner',
    phone: '2025550123',
    graduationYear: String(new Date().getFullYear() + 6),
    club: 'Club',
  };
  it('accepts only the training fields on both clients and preserves historical columns', () => {
    const result = trainingColumns({
      ...trainingPayload(athlete),
      school: 'ignore',
      medicalNotes: 'ignore',
      zipCode: 'ignore',
      photoUrl: 'ignore',
    });
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(Object.keys(result.fields).sort()).toEqual([
        'age',
        'club',
        'first_name',
        'graduation_year',
        'last_name',
        'phone',
        'skill_level',
        'weight_class',
      ]);
      expect(fromAthlete(result.fields)).toEqual(athlete);
    }
    expect(athleteError({ ...athlete, club: '' })).toBeNull();
  });
  it.each(['age', 'weightClass', 'phone', 'graduationYear', 'skillLevel', 'firstName', 'lastName'])(
    'requires %s',
    (k) => {
      expect(athleteError({ ...athlete, [k]: '' })).toBeTruthy();
    },
  );
  it('rejects offsite redirects and keeps the selected session', () => {
    for (const dest of ['//host', '/\\host', '/\t/host', 'https://host'])
      expect(familyReturn(dest)).toBe(false);
    expect(familyReturn('/sessions/one/register?code=abc')).toBe(true);
  });
  it('binds the invitation to the intended email', () => {
    const code = createFamilyCode();
    expect(code).toMatch(/^\d{12}$/);
    const key = familyInviteKey('a', 'a@example.invalid', code);
    expect(familyInviteKey('a', ' A@example.invalid ', code)).toBe(key);
    expect(familyInviteKey('a', 'a@example.invalid', '')).not.toBe(key);
    expect(familyInviteKey('b', 'a@example.invalid', code)).not.toBe(key);
    expect(familyInviteKey('a', 'other@example.invalid', code)).not.toBe(key);
  });
});
const user = { id: 'parent' };
const spots = ['one', 'two'].map((athleteId) => ({
  sessionId: 'session',
  athleteId,
  coachId: 'coach',
  scheduledAt: '2026-12-30T16:00Z',
}));
const args = { user, role: 'parent', source: 'cart' as const, spots, body: waiverFields('guardian', true) };
function mock(opts: { linked?: boolean; foreign?: boolean; failure?: boolean; age?: number } = {}) {
  const insert = vi.fn().mockResolvedValue({ error: opts.failure ? { message: 'failed' } : null });
  const query = {
    select: () => query,
    eq: () => query,
    maybeSingle: async () => ({ data: opts.linked ? { id: 'link' } : null }),
    in: async () => ({
      data: spots.map((spot) => ({
        id: spot.athleteId,
        active: true,
        age: opts.age ?? 12,
        parent_id: opts.foreign ? 'other' : 'parent',
      })),
    }),
  };
  const db = {
    from: (table: string) => (table === 'training_waiver_receipts' ? { insert } : query),
  } as unknown as SupabaseClient;
  return { db, insert };
}
describe('Training waiver', () => {
  it('records every selected athlete and the exact text in a single receipt', async () => {
    const { db, insert } = mock();
    expect(await recordWaiverAcceptance(db, args)).toBeNull();
    expect(insert).toHaveBeenCalledOnce();
    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({
        signer_id: user.id,
        spots,
        waiver_version: WAIVER_VERSION,
        capacity: 'guardian',
        agreement: expect.objectContaining({ sections: expect.any(Array) }),
      }),
    );
  });
  it.each([
    {},
    waiverFields('guardian', false),
    waiverFields('self', true),
    { ...args.body, waiverVersion: 'expired' },
  ])('rejects missing, mismatched or stale consent', async (body) => {
    const { db, insert } = mock();
    expect((await recordWaiverAcceptance(db, { ...args, body }))?.status).toBe(400);
    expect(insert).not.toHaveBeenCalled();
  });
  it('stops a booking on a failed receipt write', async () => {
    const { db } = mock({ failure: true });
    expect((await recordWaiverAcceptance(db, args))?.status).toBe(503);
  });
  it('does not allow teens or admins to sign for a child', () => {
    expect(signingCapacity('youth_wrestler', 'teen')).toBeNull();
    expect(signingCapacity('admin', null)).toBeNull();
    expect(signingCapacity('youth_wrestler', 'adult')).toBe('self');
  });
  it('checks the relationship before saving', async () => {
    const { db, insert } = mock({ foreign: true });
    expect((await recordWaiverAcceptance(db, args))?.status).toBe(403);
    expect(insert).not.toHaveBeenCalled();
    expect(await recordWaiverAcceptance(mock({ foreign: true, linked: true }).db, args)).toBeNull();
  });
  it('respects historical birth dates, missing ages and adult athletes', async () => {
    expect(isMinor({ age: 16, date_of_birth: '2008-01-01' }, new Date('2026-01-01'))).toBe(false);
    expect(isMinor({})).toBeNull();
    const { db, insert } = mock({ age: 18 });
    expect((await recordWaiverAcceptance(db, args))?.status).toBe(403);
    expect(insert).not.toHaveBeenCalled();
  });
});
describe('Parent contact', () => {
  it.each([
    { role: 'youth_wrestler' },
    { role: 'parent', phone: null },
    { role: 'parent', notification_preferences: { sms_opted_out: true } },
    { role: 'parent', notification_preferences: { confirmations_sms: false } },
  ])('never falls back to an athlete phone', async (data) => {
    const query = {
      select: () => query,
      eq: () => query,
      maybeSingle: async () => ({ data: { phone: '2025550123', ...data } }),
    };
    const from = vi.fn(() => query);
    expect(
      await resolveParentPhoneE164({ from } as unknown as SupabaseClient, 'parent', 'confirmations_sms'),
    ).toBeNull();
    expect(from).toHaveBeenCalledOnce();
    expect(from).toHaveBeenCalledWith('users');
  });
});
