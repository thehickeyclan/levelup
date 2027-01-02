import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { adultCoachBirthDate } from '../apps/mobile/lib/coach-birth-date';

const coachId = '00000000-0000-4000-8000-000000000001';
const facilityId = '00000000-0000-4000-8000-000000000002';
const mocks = vi.hoisted(() => ({
  admin: vi.fn(), authCreate: vi.fn(), insert: vi.fn(), notify: vi.fn(),
  emailCoach: vi.fn(), emailAdmin: vi.fn(), overlap: vi.fn(), role: 'coach',
}));
vi.mock('next/headers', () => ({ headers: async () => new Headers({ host: 'www.wrestlingguild.com' }) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: mocks.admin }));
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: coachId } } }) },
    from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { role: mocks.role } }) }) }) }),
  }),
}));
vi.mock('@/lib/email/coach-application-emails', () => ({
  getCoachApplicationsNotifyEmail: () => 'fixture@example.invalid',
  sendCoachApplicationSubmittedToAdmin: mocks.emailAdmin,
  sendCoachApplicationSubmittedToCoach: mocks.emailCoach,
}));
vi.mock('@/lib/notify-session-scheduled-followers', () => ({
  isSessionAlertable: (policy: string, status: string) => policy === 'public' && status === 'scheduled',
  notifySessionScheduledFollowers: mocks.notify,
}));
vi.mock('@/lib/coach-session-pricing', () => ({ getRecommendedPricePerParticipant: async () => 60 }));
vi.mock('@/lib/coach-session-overlap', () => ({
  COACH_SESSION_OVERLAP_ERROR: 'Schedule conflict', findCoachSessionTimeOverlap: mocks.overlap,
}));
vi.mock('@/lib/coach-facilities', () => ({ ensureCoachFacilityLinked: async () => undefined }));
import { POST as apply } from '../app/api/auth/coach-application/route';
import { POST as createSession } from '../app/api/admin/sessions/route';

function req(path: string, data: object) {
  return new NextRequest('https://www.wrestlingguild.com' + path, {
    method: 'POST', headers: { host: 'www.wrestlingguild.com', 'content-type': 'application/json' },
    body: JSON.stringify(data),
  });
}
const signup = {
  firstName: 'Synthetic', lastName: 'Coach', email: 'coach@example.invalid',
  phone: '9195550100', dateOfBirth: '01/15/1990', coachType: 'club_hs_coach',
  school: 'Fixture club', password: 'synthetic-password', agreesToTerms: true,
};
const session = {
  athleteId: coachId, facilityId, scheduledDate: '2030-06-05', scheduledTime: '10:00',
  maxParticipants: 8, pricePerParticipant: 50, joinPolicy: 'public', published: true,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.role = 'coach';
  mocks.overlap.mockResolvedValue(null);
  mocks.authCreate.mockResolvedValue({ data: { user: { id: coachId } }, error: null });
  mocks.admin.mockReturnValue({
    auth: { admin: { createUser: mocks.authCreate } },
    from: (table: string) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data:
        table === 'athletes' ? { id: coachId, payout_rate: 0.85 } :
        table === 'facilities' ? { id: facilityId } : null, error: null }) }) }),
      insert: (row: Record<string, unknown>) => {
        mocks.insert(table, { ...row });
        return { error: null, select: () => ({ single: async () => ({
          data: { id: 'fixture-session', ...row }, error: null,
        }) }) };
      },
    }),
  });
});

describe('coach application actual handler, all external effects mocked', () => {
  it.each([
    { dateOfBirth: '2020-01-01' }, { dateOfBirth: '02/30/1990' },
    { agreesToTerms: false }, { agreesToTerms: 'true' },
  ])('rejects invalid age/date or consent before writes: %j', async (override) => {
    expect((await apply(req('/api/auth/coach-application', { ...signup, ...override }))).status).toBe(400);
    expect(mocks.admin).not.toHaveBeenCalled();
    expect(mocks.emailCoach).not.toHaveBeenCalled();
  });
  it('normalizes iPhone date, persists current agreement and preserves pending directory status', async () => {
    expect((await apply(req('/api/auth/coach-application', signup))).status).toBe(200);
    expect(mocks.insert).toHaveBeenCalledWith('athletes', expect.objectContaining({
      date_of_birth: '1990-01-15', active: false, status: 'pending', agreement_signed_at: expect.any(String),
    }));
    expect(mocks.emailCoach).toHaveBeenCalledOnce();
    expect(mocks.emailAdmin).toHaveBeenCalledOnce();
  });
  it('uses ET birthday boundary and validates real calendar dates', () => {
    const now = new Date('2026-12-30T04:59:00Z');
    expect(adultCoachBirthDate('2008-12-30', now)).toBeNull();
    expect(adultCoachBirthDate('12/29/2008', now)).toBe('2008-12-29');
    expect(adultCoachBirthDate('2000-02-29', now)).toBe('2000-02-29');
    expect(adultCoachBirthDate('2001-02-29', now)).toBeNull();
  });
});

describe('coach session creation actual handler, all external effects mocked', () => {
  it.each([
    ['private', 1, 'invite_only', false],
    ['partner', 2, 'public', true],
    ['small_group', 8, 'public', true],
  ])('%s persists intended capacity and visibility and only notifies for public', async (sessionType, max, policy, notify) => {
    const res = await createSession(req('/api/admin/sessions', { ...session, sessionType }));
    expect(res.status).toBe(200);
    expect(mocks.insert).toHaveBeenCalledWith('sessions', expect.objectContaining({
      max_participants: max, join_policy: policy, price_per_participant: 50, session_payout_rate: 0.85,
    }));
    expect(mocks.notify).toHaveBeenCalledTimes(notify ? 1 : 0);
  });
  it('does not notify for invite-only or unpublished groups', async () => {
    for (const body of [{ joinPolicy: 'invite_only' }, { published: false }]) {
      expect((await createSession(req('/api/admin/sessions', { ...session, ...body }))).status).toBe(200);
    }
    expect(mocks.notify).not.toHaveBeenCalled();
  });
  it('rejects mismatched owners, invalid session policy and overlapping sessions without insert', async () => {
    expect((await createSession(req('/api/admin/sessions', { ...session, athleteId: facilityId }))).status).toBe(403);
    expect((await createSession(req('/api/admin/sessions', { ...session, sessionType: 'wrong' }))).status).toBe(400);
    mocks.overlap.mockResolvedValueOnce({ id: 'fixture-conflict' });
    expect((await createSession(req('/api/admin/sessions', session))).status).toBe(409);
    expect(mocks.insert).not.toHaveBeenCalled();
    expect(mocks.notify).not.toHaveBeenCalled();
  });
});
