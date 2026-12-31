import { describe, expect, it } from 'vitest';
import { acceptedPurchase } from './accepted-purchase';
import { orderDeadline, payable, zonedDeadline, pendingPayoutStatus, checkoutPaymentGuidance, pendingOrderGuidance } from '@/apps/mobile/lib/market-order-presentation';
const order = { id: '00000000-0000-4000-8000-000000000001', listing_id:'00000000-0000-4000-8000-000000000002', amount_cents:10000, shipping_cents:0, created_at:'2026-12-31T02:10:00Z', status:'pending_payment' };
const now = Date.parse(order.created_at);
describe('accepted cash purchase communication', () => {
  it('removes all payment instruction copy for expired checkout', () => {
    expect(checkoutPaymentGuidance(true)).toBeNull();
    expect(checkoutPaymentGuidance(false)).toContain('Stripe');
  });
  it('removes expired buyer order-detail instructions, including missing deadline, while preserving live and checking states', () => {
    for (const deadline of [order.created_at, null, 'invalid']) {
      expect(pendingOrderGuidance('buyer',false,deadline,now,false)).toBe('Payment window ended. Refresh to check the latest status.');
      expect(pendingOrderGuidance('seller',false,deadline,now,false)).toContain('Do not ship');
    }
    expect(pendingOrderGuidance('buyer',false,orderDeadline(order.created_at,'cash'),now,false)).toContain('pay securely with Stripe');
    expect(pendingOrderGuidance('buyer',false,order.created_at,now,true)).toContain('Checking');
    expect(pendingOrderGuidance('seller',true,orderDeadline(order.created_at,'trade'),now,false)).toContain('before shipping');
    expect(pendingOrderGuidance('buyer',true,order.created_at,now,false)).toContain('Payment window ended');
  });
  it('does not present unpaid orders as waiting for delivery', () => {
    expect(pendingPayoutStatus()).toContain('until the buyer pays');
  });
  it('uses the stored total, fixed trusted URL and actual deadline for all three channels', () => {
    const n = acceptedPurchase(order, now)!;
    expect(n.total).toBe('$100.00');
    expect(n.due).toContain('Dec 31, 2026');
    expect(n.due).toContain('9:10 PM EST');
    expect(n.sms).toContain(n.url); expect(n.html).toContain(n.url); expect(n.text).toContain(n.url);
    expect(n.url).toBe('https://www.wrestlingguild.com' + n.link);
    expect(n.html.match(/<a /g)).toHaveLength(1);
    expect(n.action).toBe('Complete purchase');
    expect(acceptedPurchase({...order, shipping_cents:1000},now)?.total).toBe('$110.00');
  });
  it('does not generate a payment prompt for paid, expired, invalid or unsafe orders', () => {
    for (const patch of [{ status:'paid' }, { status:'cancelled' }, { id:'evil?token=123' }, { listing_id:'//evil.example' }, { shipping_cents:-1 }, { amount_cents:NaN }, { created_at:'invalid' }])
      expect(acceptedPurchase({...order,...patch},now)).toBeNull();
    expect(acceptedPurchase(order,now+24*3600000)).toBeNull();
  });
  it('uses elapsed hours, labels EST/EDT correctly, never renews on retry', () => {
    const d = orderDeadline('2026-03-07T16:00:00Z','cash');
    expect(zonedDeadline(d)).toContain('12:00 PM EDT');
    expect(payable(d,Date.parse(d!))).toBe(false);
    expect(orderDeadline(order.created_at,'cash')).toBe(acceptedPurchase(order,now+1000)?.deadline);
    expect(Date.parse(orderDeadline(order.created_at,'trade')!)-now).toBe(72*3600000);
    expect(Date.parse(orderDeadline(order.created_at,'direct')!)-now).toBe(35*60000);
  });
});
