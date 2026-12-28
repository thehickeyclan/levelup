import { GUILD_PERCENT_DISPLAY } from './pricing';
import { describe, expect, it, vi } from 'vitest';
import type { TenantConfig } from '@/config/tenants';
import { coachResources, firstSessionSteps, coachSignupOffer, coachBookingFee } from '../apps/mobile/lib/coach-start';
import { sendCoachApplicationSubmittedToCoach } from './email/coach-application-emails';
import { sendTransactionalEmail } from './email/send-transactional';
vi.mock('./email/send-transactional', () => ({ sendTransactionalEmail: vi.fn() }));
describe('Self-service coaching', () => {
  it('shows free setup alongside the current booking fee on both clients', () => {
    expect(coachSignupOffer).toBe('Free until your first booking.');
    expect(coachBookingFee).toContain(`${GUILD_PERCENT_DISPLAY}% of each paid booking`);
  });
  it('sends a setup guide to the coach without promising approval or paid bookings', async () => {
    await sendCoachApplicationSubmittedToCoach({
      to: 'coach@example.invalid',
      firstName: '<Example>',
      tenant: { productName: 'The Guild', supportEmail: 'support@example.invalid' } as TenantConfig,
      baseUrl: 'https://example.invalid/',
    });
    expect(sendTransactionalEmail).toHaveBeenCalledOnce();
    const message = vi.mocked(sendTransactionalEmail).mock.calls[0][0];
    expect(message.to).toBe('coach@example.invalid');
    expect(message.html).not.toContain('<Example>');
    for (const body of [message.html, message.text]) {
      expect(body).toContain('https://example.invalid/coach-welcome');
      expect(body).toContain('/coach-agreement');
      expect(body).toContain('/waiver');
      expect(body).not.toMatch(/approved|approval|verif|24.hours|paid today|contractor/i);
    }
  });
  it('keeps first-session help and family terms together', () => {
    expect(firstSessionSteps.map((x) => x.text).join(' ')).toMatch(
      /Private.*price.*Invite only.*booking link/,
    );
    expect(coachResources.map((x) => x[1])).toEqual(['/coach-agreement', '/terms', '/waiver', '/privacy']);
  });
});
