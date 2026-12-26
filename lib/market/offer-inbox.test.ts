import { describe, expect, it } from 'vitest';
import {
  canAccept,
  counterDraft,
  offerStatus,
  inboxSections,
  remaining,
  terms,
  type Offer,
} from './offer-inbox';
import { calcMarketFees, calcMarketTradeFees } from './fees';

const now = Date.parse('2026-12-26T15:00:00Z');
const pair = {
  id: 'shoe',
  brand: 'Nike',
  model: 'Freek',
  price_cents: 20000,
  status: 'active',
  image: null,
  shipping_cents: 1000,
};
const incoming: Offer = {
  id: 'incoming',
  pair,
  direction: 'received',
  trade: null,
  type: 'cash',
  amount: 18049,
  message: null,
  thread: null,
  buyer: null,
  status: 'pending',
  created: '2026-12-25T00:00:00Z',
  expires: '2026-12-26T17:06:00Z',
  order: null,
  deal: null,
};
const sent: Offer = { ...incoming, id: 'sent', direction: 'sent' };
describe('Guild Market Offers', () => {
  it('moves expired requests to history even before the database job runs', () => {
    const cutoff = Date.parse(incoming.expires);
    expect(remaining(incoming.expires, now)).toBe('2h 6m left');
    expect(remaining(incoming.expires, cutoff)).toBe('Expired');
    expect(offerStatus(incoming, cutoff)).toBe('expired');
    expect(canAccept(incoming, cutoff)).toBe(false);
    expect(inboxSections([incoming, sent], cutoff)).toEqual({
      received: [],
      sent: [],
      history: [incoming, sent],
    });
  });
  it('prioritizes checkout then the nearest expiration and keeps a history', () => {
    const checkout = { ...sent, status: 'accepted', order: { id: 'order', status: 'pending_payment' } };
    const soon = { ...sent, id: 'soon', expires: '2026-12-26T15:16:00Z' };
    const past = { ...incoming, status: 'declined' };
    const ended = { ...sent, status: 'accepted', order: { id: 'done', status: 'completed' } };
    const view = inboxSections([incoming, sent, soon, past, checkout, ended], now);
    expect(view.sent).toEqual([checkout, soon, sent]);
    expect(view.received).toEqual([incoming]);
    expect(view.history).toEqual([past, checkout, ended]);
  });
  it('quotes the existing fees per side with exact cents', () => {
    expect(terms(incoming).payoutCents).toBe(calcMarketFees(18049).payoutCents);
    expect(terms(incoming).tradeFee).toBe(0);
    for (const offer of [incoming, sent]) {
      const t = terms({ ...offer, type: 'cash_and_trade' });
      expect(t.tradeFee).toBe(
        calcMarketTradeFees({ bootAmountCents: 18049, paysBootFee: offer.direction === 'sent' })
          .totalFeeCents,
      );
      expect(t.net).toBe(t.payoutCents - t.tradeFee);
    }
  });
  it('prevents accepting an unavailable trade, an inactive pair, or your own bid', () => {
    expect(canAccept(incoming, now)).toBe(true);
    expect(canAccept(sent, now)).toBe(false);
    expect(canAccept({ ...incoming, type: 'trade' }, now)).toBe(false);
    expect(
      canAccept({ ...incoming, type: 'trade', trade: { ...pair, id: 'other', status: 'archived' } }, now),
    ).toBe(false);
    expect(canAccept({ ...incoming, pair: { ...pair, status: 'sold' } }, now)).toBe(false);
  });
  it('makes an editable price proposal without changing the original offer', () => {
    expect(counterDraft(incoming, 99)).toBe('');
    expect(counterDraft(incoming, 19050)).toContain('$190.50');
    expect(incoming.amount).toBe(18049);
    expect(incoming.status).toBe('pending');
  });
});
