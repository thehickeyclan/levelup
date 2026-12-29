import { describe, expect, it } from 'vitest';
import { editorCounts, statusSnapshot } from './pulse';

describe('admin Market activity', () => {
  it('separates repeat editing days from repeated records and multiple people', () => {
    const day = { owner_id: 'a', key: '2026-12-28' };
    expect(
      editorCounts({ data: [day, day, { ...day, owner_id: 'b' }, { ...day, key: '2026-12-27' }], count: 4 }),
    ).toEqual({ editors: 2, returning: 1 });
  });
  it('withholds partial or failed counts and distinguishes zero', () => {
    expect(editorCounts({ data: [], count: 0 })).toEqual({ editors: 0, returning: 0 });
    expect(editorCounts({ data: [], count: 1 })).toBeNull();
    expect(statusSnapshot({ data: null, count: null })).toBeNull();
    expect(statusSnapshot({ data: [], count: 2 })).toBeNull();
    expect(statusSnapshot({ data: [], count: 0, error: {} })).toBeNull();
    expect(statusSnapshot({ data: [], count: 0 })?.('accepted')).toBe(0);
  });
  it('keeps accepted offers separate from payments, holds, and receipts', () => {
    const data = [
      'accepted',
      'countered',
      'completed',
      'paid',
      'disputed',
      'refunded',
      'cancelled',
      'pending_payment',
      'shipped',
      'paid',
    ].map((status) => ({ status }));
    const count = statusSnapshot({ data, count: data.length });
    expect(count?.('accepted')).toBe(1);
    expect(count?.('paid', 'shipped', 'delivered', 'completed')).toBe(4);
    expect(count?.('completed')).toBe(1);
  });
});
