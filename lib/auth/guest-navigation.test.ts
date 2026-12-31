import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SignupAgeScreen } from '@/components/signup-age-screen';
import { GuestNavigation } from '@/components/guest-navigation';
import { guestLinks, localReturn, signupFor } from './guest-navigation';

describe('guest navigation', () => {
  beforeAll(() => vi.stubGlobal('React', React));
  afterAll(() => vi.unstubAllGlobals());

  it('keeps Market, Training, Coaches and both account actions in the main menu', () => {
    const html = renderToStaticMarkup(React.createElement(GuestNavigation, { pathname: '/', params: new URLSearchParams() }));
    const links = Array.from(html.matchAll(/href="([^"]+)"/g), m => m[1]);
    expect(links).toEqual(['/', '/market', '/training', '/coaches', '/login', '/market-signup']);
    expect(html).toContain('Create Free Account');
  });

  it.each(['/coaches', '/requirements', '/coach-agreement'])('routes %s visitors to coach signup', pathname => {
    const html = renderToStaticMarkup(React.createElement(GuestNavigation, { pathname, params: new URLSearchParams() }));
    expect(html).toContain('href="/signup/coach"');
    expect(html).toContain('Create coach account');
    expect(html).not.toContain('Create Free Account');
  });

  it('asks about age before collecting contact information or a training role', () => {
    const html = renderToStaticMarkup(React.createElement(SignupAgeScreen, { onContinue: vi.fn() }));
    expect(html).toContain('When were you born?');
    expect(html).toContain('bday-month');
    expect(html).toContain('bday-year');
    expect(html).not.toMatch(/type="(email|tel|password)"|Parent Sign Up|Wrestler Sign Up/);
  });

  it('returns to the same shoe through login or signup without forwarding arbitrary URL data', () => {
    const destination = '/market/listing/pair-1';
    const { loginHref, signupHref } = guestLinks(destination, new URLSearchParams('token=drop'));
    expect(loginHref).toBe('/login?redirect=%2Fmarket%2Flisting%2Fpair-1');
    expect(signupHref).toBe('/market-signup?redirect=%2Fmarket%2Flisting%2Fpair-1');
    expect(guestLinks('/login', new URLSearchParams(loginHref.split('?')[1])).signupHref).toBe(signupHref);
  });

  it('preserves filters and distinguishes training registration from Market', () => {
    expect(guestLinks('/market', new URLSearchParams('size=9.5&brand=ASICS&secret=drop')).signupHref)
      .toBe(signupFor('/market?size=9.5&brand=ASICS'));
    expect(guestLinks('/training', new URLSearchParams('tab=coaches')).signupHref)
      .toBe('/signup?redirect=%2Ftraining%3Ftab%3Dcoaches');
    expect(signupFor('/join/invite')).toBe('/signup?redirect=%2Fjoin%2Finvite');
  });

  it.each(['//other.example', 'https://other.example', '/\\other.example', '/\t/other.example', 'javascript:foo'])('rejects nonlocal return %j', path => {
    expect(localReturn(path)).toBeNull();
    expect(signupFor(path)).toBe('/signup');
  });
});
