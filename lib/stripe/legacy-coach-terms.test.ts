import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { coachPayment } from '../../apps/mobile/lib/coach-access';
import { FirstInvoiceReview } from '../../components/coach/first-invoice-review';
import { coachPayoutFromParentPrice, GUILD_PERCENT_DISPLAY } from '../pricing';
import { plans } from './initial-invoice';

it('keeps the current agreement and split intact until the software program is released', () => {
  expect(coachPayoutFromParentPrice(60)).toBe(51);
  expect(GUILD_PERCENT_DISPLAY).toBe(15);
  expect(coachPayment).toContain('you keep 85% and Guild takes 15%');
  const contract = readFileSync('components/guild-independent-contractor-agreement.tsx', 'utf8');
  expect(contract).toContain('Independent Contractor Agreement');
  expect(contract).toContain('within 7 days');
  for (const file of [
    'app/(auth)/signup/coach/page.tsx',
    'components/coaches/coaches-landing.tsx',
    'components/coach/coach-welcome-client.tsx',
    'app/faqs/page.tsx',
    'apps/mobile/app/(auth)/signup.tsx',
  ]) {
    const page = readFileSync(file, 'utf8');
    expect(page.match(/\bcoachPayment\b/g)?.length).toBeGreaterThanOrEqual(2);
    expect(page).not.toMatch(/FirstInvoiceReview|firstPaidBooking|GM-S1|\$(20|49)\s*(?:\/mo|a month)/i);
  }
});
it.each(['solo', 'club'] as const)('discloses %s amount and recurrence without auto-confirming', (plan) => {
  const markup = renderToStaticMarkup(
    createElement(FirstInvoiceReview, {
      businessName: 'Fixture',
      quote: { plan, amount: plans[plan] },
      reference: 'sample',
    }),
  );
  const amount = plan === 'solo' ? '$20.00' : '$49.00';
  expect(markup).toContain(amount + ' USD due today');
  expect(markup).toContain(amount + ' USD every month');
  expect(markup).toContain('pause or cancel');
  expect(markup).toContain('Not now');
  expect(markup).toContain('Continue to Stripe to pay ' + amount);
  expect(markup).not.toContain('checked');
});
