// Presentation only; the authoritative reservation is never modified.
export function orderDeadline(createdAt: unknown, kind: 'cash' | 'trade' | 'direct'): string | null {
  if (typeof createdAt !== 'string') return null;
  const created = Date.parse(createdAt);
  if (!Number.isFinite(created)) return null;
  return new Date(created + (kind === 'trade' ? 72 * 3600000 : kind === 'cash' ? 24 * 3600000 : 35 * 60000)).toISOString();
}
export function zonedDeadline(deadline: string | null | undefined): string | null {
  if (!deadline || !Number.isFinite(Date.parse(deadline))) return null;
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', weekday: 'short', year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
  }).format(new Date(deadline));
}
export function payable(deadline: string | null | undefined, now: number) {
  return !!deadline && Date.parse(deadline) > now;
}

export function pendingPayoutStatus(): string {
  return 'Payout is not available until the buyer pays and delivery is confirmed.';
}

export function checkoutPaymentGuidance(expired: boolean): string | null {
  return expired ? null : 'Review the total, then enter your U.S. shipping address and payment details on Stripe. Under 18? Ask a parent to help.';
}

export function pendingOrderGuidance(role: 'buyer' | 'seller', trade: boolean, deadline: string | null | undefined, now: number, checking: boolean) {
  if (checking) return 'Checking your payment with Stripe…';
  if (!payable(deadline,now)) return role === 'seller' ? 'Payment window ended. Do not ship. Refresh to check the latest status.' : 'Payment window ended. Refresh to check the latest status.';
  return role === 'seller' ? 'Wait for payment before shipping.' : trade ? 'Both trade fees come first.' : 'Review the total and pay securely with Stripe.';
}
