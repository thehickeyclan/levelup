import { orderDeadline, payable, zonedDeadline } from '@/apps/mobile/lib/market-order-presentation';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const origin = 'https://www.wrestlingguild.com';
type Purchase = { id: string; listing_id: string; amount_cents: number; shipping_cents: number; status: string; created_at: string };

/** No user-supplied title, address, credentials or links in an outbound transaction notification. */
export function acceptedPurchase(order: Purchase, now = Date.now()) {
  const deadline = orderDeadline(order.created_at, 'cash');
  if (order.status !== 'pending_payment' || !uuid.test(order.id) || !uuid.test(order.listing_id) ||
      !payable(deadline, now) || !Number.isSafeInteger(order.amount_cents) || order.amount_cents < 100 ||
      !Number.isSafeInteger(order.shipping_cents) || order.shipping_cents < 0 ||
      !Number.isSafeInteger(order.amount_cents + order.shipping_cents)) return null;
  const link = '/market/listing/' + order.listing_id + '/checkout?order=' + order.id;
  const url = origin + link;
  const due = zonedDeadline(deadline)!;
  // Generic CTA stays accurate if checkout needs to reconfirm a tax or shipping change.
  const action = 'Complete purchase';
  const total = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format((order.amount_cents + order.shipping_cents) / 100);
  const body = `Your offer was accepted. Reserved total: ${total}. Pay by ${due}.`;
  return {
    link, url, due, deadline, total, action, body,
    subject: 'Guild Market | Your offer was accepted',
    sms: `Guild Market: ${body} ${action}: ${url}`,
    text: `${body}\n\n${action}: ${url}\n\nSign in to review and confirm your total before paying.`,
    html: `<div style="font-family:Arial,sans-serif;color:#191714;max-width:540px;margin:auto;padding:24px"><p style="font-size:15px;font-weight:bold">Guild Market</p><h1 style="font-size:28px;line-height:1.2">Your offer was accepted.</h1><p style="font-size:18px">Reserved total: <strong>${total}</strong></p><p>Pay by ${due}.</p><p><a href="${url}" style="display:inline-block;background:#dfbb78;color:#191714;padding:14px 22px;border-radius:12px;font-weight:bold;text-decoration:none">${action}</a></p><p>Sign in to review and confirm your total before paying.</p></div>`,
  };
}
