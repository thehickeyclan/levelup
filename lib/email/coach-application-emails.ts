import type { TenantConfig } from '@/config/tenants';
import { sendTransactionalEmail } from '@/lib/email/send-transactional';

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export async function sendCoachApplicationSubmittedToCoach(params: {
  to: string;
  firstName: string;
  tenant: TenantConfig;
  baseUrl: string;
}) {
  const { to, firstName, tenant, baseUrl } = params;
  const name = escapeHtml(firstName.trim() || 'there');
  const product = escapeHtml(tenant.productName);
  const welcomeUrl = `${baseUrl.replace(/\/$/, '')}/coach-welcome`;

  const origin = baseUrl.replace(/\/$/, '');
  const steps =
    'Choose Private for one athlete. Pick a location and time, set your price, then create the session. Copy the booking link and share it with a family.';
  const links = [
    ['Set up your first session', welcomeUrl],
    ['Coach agreement', origin + '/coach-agreement'],
    ['Terms', origin + '/terms'],
    ['Family waiver', origin + '/waiver'],
  ];
  const html = `<!DOCTYPE html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111;max-width:560px;">
    <p>Hi ${name},</p><p>Welcome to ${product}. Your coach account is ready.</p>
    <p>${steps}</p>
    ${links.map(([label, url]) => `<p><a href="${escapeHtml(url)}">${label}</a></p>`).join('')}
    <p>For help, email ${escapeHtml(tenant.supportEmail)}.</p></body></html>`;
  const text = [
    `Hi ${firstName.trim() || 'Coach'},`,
    `Welcome to ${tenant.productName}. Your coach account is ready.`,
    steps,
    ...links.map(([label, url]) => label + ' — ' + url),
    `For help, email ${tenant.supportEmail}.`,
  ].join('\n\n');

  return sendTransactionalEmail({
    to,
    subject: `Your ${tenant.productName} coach account is ready`,
    html,
    text,
    replyTo: tenant.supportEmail,
  });
}

export async function sendCoachApplicationApproved(params: {
  to: string;
  firstName: string;
  tenant: TenantConfig;
  baseUrl: string;
}) {
  const { to, firstName, tenant, baseUrl } = params;
  const name = escapeHtml(firstName.trim() || 'there');
  const dashboardUrl = `${baseUrl.replace(/\/$/, '')}/coach-welcome`;

  const html = `
<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111;max-width:560px;">
  <p>Hi ${name},</p>
  <p>Great news — your ${escapeHtml(tenant.productName)} page is now in the public coach directory. Check your times and prices.</p>
  <p>Sign in to keep building: <a href="${escapeHtml(dashboardUrl)}">${escapeHtml(dashboardUrl)}</a></p>
  <p>— ${escapeHtml(tenant.productName)}</p>
</body></html>
`.trim();

  const text = [
    `Hi ${firstName.trim() || 'there'},`,
    '',
    `Your ${tenant.productName} page is now in the public coach directory. Check your times and prices.`,
    '',
    `Go to your welcome checklist: ${dashboardUrl}`,
    '',
    `— ${tenant.productName}`,
  ].join('\n');

  return sendTransactionalEmail({
    to,
    subject: `Your directory listing — ${tenant.productName} coach`,
    html,
    text,
    replyTo: tenant.supportEmail,
  });
}

export async function sendCoachApplicationRejected(params: {
  to: string;
  firstName: string;
  reason: string;
  tenant: TenantConfig;
}) {
  const { to, firstName, reason, tenant } = params;
  const name = escapeHtml(firstName.trim() || 'there');
  const safeReason = escapeHtml(reason.trim());

  const html = `
<!DOCTYPE html>
<html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#111;max-width:560px;">
  <p>Hi ${name},</p>
  <p>Your ${escapeHtml(tenant.productName)} coach account is restricted.</p>
  <p><strong>Note from the team:</strong><br />${safeReason.replace(/\n/g, '<br />')}</p>
  <p>If you have questions, contact ${escapeHtml(tenant.supportEmail)}.</p>
  <p>— ${escapeHtml(tenant.productName)}</p>
</body></html>
`.trim();

  const text = [
    `Hi ${firstName.trim() || 'there'},`,
    '',
    `Your ${tenant.productName} coach account is restricted.`,
    '',
    `Note: ${reason.trim()}`,
    '',
    `Questions: ${tenant.supportEmail}`,
    '',
    `— ${tenant.productName}`,
  ].join('\n');

  return sendTransactionalEmail({
    to,
    subject: `Update on your ${tenant.productName} coach account`,
    html,
    text,
    replyTo: tenant.supportEmail,
  });
}
