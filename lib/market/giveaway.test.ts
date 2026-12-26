import { describe, it, expect, vi, afterEach } from 'vitest';
import { openGiveaway } from './giveaway';
import { GET } from '@/app/(market)/market/giveaway/enter/route';

const prize = {
  prize: 'Sample shoes',
  photo: '/giveaways/sample.webp',
  startsAt: '2027-01-01T00:00:00Z',
  endsAt: '2027-01-04T00:00:00Z',
  post: 'https://www.instagram.com/p/test_1-A/',
};
const start = Date.parse(prize.startsAt);
const end = Date.parse(prize.endsAt);

describe('Guild Market giveaway', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
  });

  it('only opens during the configured window', () => {
    expect(openGiveaway(null, start)).toBeNull();
    expect(openGiveaway(prize, start - 1)).toBeNull();
    expect(openGiveaway(prize, start)).toEqual(prize);
    expect(openGiveaway(prize, end - 1)).toEqual(prize);
    expect(openGiveaway(prize, end)).toBeNull();
  });

  it.each([
    { prize: ' ' }, { photo: '' }, { photo: '//example.org/a.jpg' },
    { post: 'https://www.instagram.com.example.org/p/id/' },
    { post: 'https://www.instagram.com/profile/' },
    { startsAt: '2026-02-31T00:00:00Z' }, { endsAt: '2029-01-01' },
    { startsAt: prize.endsAt },
  ])('fails closed with an invalid field %o', (field) => {
    expect(openGiveaway({ ...prize, ...field }, start)).toBeNull();
  });

  it('checks activation and expiration again on the actual handoff', () => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
    vi.stubEnv('GUILD_SHOE_PRIZE', prize.prize);
    vi.stubEnv('GUILD_SHOE_PHOTO', prize.photo);
    vi.stubEnv('GUILD_SHOE_START', prize.startsAt);
    vi.stubEnv('GUILD_SHOE_END', prize.endsAt);
    vi.stubEnv('GUILD_SHOE_POST', prize.post);
    vi.stubEnv('GUILD_SHOE_GIVEAWAY_ENABLED', 'false');
    expect(GET().headers.get('location')).toBe('/market/giveaway');
    vi.stubEnv('GUILD_SHOE_GIVEAWAY_ENABLED', 'true');
    const result = GET();
    expect(result.status).toBe(303);
    expect(result.headers.get('location')).toBe(prize.post);
    expect(result.headers.get('cache-control')).toContain('no-store');
    vi.setSystemTime(end);
    expect(GET().headers.get('location')).toBe('/market/giveaway');
  });
});
