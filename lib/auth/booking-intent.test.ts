import { describe, it, expect } from 'vitest';
import { coachReturn } from '../../apps/mobile/lib/booking-intent';
import { guestLinks, signupFor } from './guest-navigation';
const id = '00000000-0000-4000-8000-000000000001';

describe('training registration return', () => {
  it('resumes only known screens for a valid coach', () => {
    expect(coachReturn(id, 'book')?.params).toEqual({ athleteId: id });
    expect(coachReturn(id, 'request')?.params).toEqual({ coach: id });
    expect(coachReturn(id, '//evil')?.pathname).toBe('/coach/[id]');
    expect(coachReturn('../other', 'book')).toBeNull();
    expect(coachReturn([id], 'book')).toBeNull();
  });
  it('keeps coach, day and location through login without roster or token data', () => {
    const params = new URLSearchParams('tab=sessions&coach=a&location=x&date=2027-01-01&token=private&wrestler=w');
    const links = guestLinks('/training', params);
    expect(links.signupHref).toBe(signupFor('/training?tab=sessions&coach=a&location=x&date=2027-01-01'));
    expect(guestLinks('/login', new URLSearchParams(links.loginHref.split('?')[1])).signupHref).toBe(links.signupHref);
    expect(guestLinks('/coach/' + id, params).signupHref).toBe(signupFor('/coach/' + id));
  });
});
