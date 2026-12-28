import { it, beforeEach, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from '@/app/api/market/offers/[id]/respond/route';
import { cancelPending, reserveOrder } from './reservation';
import { loadDeal } from './negotiation';
import type { SupabaseClient } from '@supabase/supabase-js';
const notify = vi.fn();
vi.mock('@/lib/notifications', () => ({ createNotification: (...args: unknown[]) => notify(...args) }));
vi.mock('@/lib/twilio', () => ({
  normalizePhone: () => null,
  sendSms: () => {
    throw Error('No sends');
  },
}));
vi.mock('@/lib/guild-messaging', () => ({ findOrCreateThread: async () => 'thread' }));
vi.mock('@/lib/market/auth', () => ({
  requireMarketUser: async () => ({ tenant: { slug: 'guild' }, user: { id: actor } }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }));
type Row = Record<string, unknown>;
let actor: string, rows: Record<string, Row[]>, pair: Row, bid: Row;
const db = {
  from(table: string) {
    let selection = rows[table],
      update: Row | undefined;
    const execute = () => {
      if (update) selection.forEach((row) => Object.assign(row, update));
      return { data: selection };
    };
    return {
      select() {
        return this;
      },
      order() {
        return this;
      },
      eq(k: string, v: unknown) {
        selection = selection.filter((row) => row[k] === v);
        return this;
      },
      gt(k: string, v: string) {
        selection = selection.filter((row) => String(row[k]) > v);
        return this;
      },
      is(k: string, v: unknown) {
        return this.eq(k, v);
      },
      in(k: string, v: unknown[]) {
        selection = selection.filter((row) => v.includes(row[k]));
        return this;
      },
      limit(n: number) {
        return { data: selection.slice(0, n) };
      },
      insert(row: Row) {
        selection = [{ id: 'order', stripe_checkout_session_id: null, ...row }];
        rows[table].push(...selection);
        return this;
      },
      update(patch: Row) {
        update = patch;
        return this;
      },
      then(cb: (value: unknown) => unknown) {
        return Promise.resolve(cb(execute()));
      },
      maybeSingle() {
        const data = execute().data;
        return { data: data.length === 1 ? { ...data[0] } : null };
      },
      single() {
        return this.maybeSingle();
      },
    };
  },
} as unknown as SupabaseClient;
const thread = {
  tenant_slug: 'guild',
  offer_id: 'bid',
  is_public: false,
  listing_id: 'pair',
  participant_ids: ['buyer', 'seller'],
};
beforeEach(() => {
  notify.mockClear();
  actor = 'seller';
  pair = {
    id: 'pair',
    seller_id: 'seller',
    tenant_slug: 'guild',
    price_cents: 75000,
    accepts_offers: true,
    listing_type: 'sell',
    shipping_cents: 1000,
    condition: 'good',
    status: 'active',
    locked_buyer_id: null,
  };
  bid = {
    id: 'bid',
    tenant_slug: 'guild',
    'market_listings.tenant_slug': 'guild',
    market_listings: pair,
    buyer_id: 'buyer',
    listing_id: 'pair',
    amount_cents: 65000,
    offer_type: 'cash',
    revisions: [],
    status: 'pending',
    expires_at: new Date(Date.now() + 60000).toISOString(),
  };
  rows = {
    market_listings: [pair],
    market_orders: [],
    market_offers: [bid],
    users: [
      { id: 'buyer', role: 'youth_wrestler' },
      { id: 'seller', role: 'parent' },
    ],
    guild_message_blocks: [],
    guild_threads: [{ ...thread, id: 't', thread_type: 'offer' }],
    market_offer_minimums: [],
    market_listing_sizes: [],
    market_ai_analysis: [],
  };
});
function reply(action: string, version = bid.expires_at, amount = 70000) {
  return POST(
    new NextRequest('https://example.test', {
      method: 'POST',
      body: JSON.stringify({ action, version, amount }),
    }),
    { params: Promise.resolve({ id: 'bid' }) },
  );
}
it('rejects wrong participants, keeps the listing context and freezes blocked negotiations', async () => {
  expect(await loadDeal(db, thread, 'other')).toBeNull();
  expect(await loadDeal(db, { ...thread, listing_id: 'other' }, 'seller')).toBeNull();
  expect(await loadDeal(db, { ...thread, is_public: true }, 'seller')).toBeNull();
  expect((await loadDeal(db, thread, 'buyer'))?.amount).toBe(65000);
  rows.guild_message_blocks.push({ blocker_id: 'buyer', blocked_id: 'seller' });
  expect((await reply('counter')).status).toBe(403);
  expect(notify).not.toHaveBeenCalled();
});
it('allows only the other participant to respond to the last version', async () => {
  const first = bid.expires_at;
  expect((await reply('counter')).status).toBe(200);
  expect(bid.amount_cents).toBe(70000);
  expect(notify.mock.calls[0][1]).toMatchObject({ user_id: 'buyer', skipPush: true });
  expect((await reply('accept')).status).toBe(403);
  actor = 'buyer';
  expect((await reply('accept', first)).status).toBe(409);
  expect((await reply('counter', bid.expires_at, 68000)).status).toBe(200);
  actor = 'seller';
  expect((await reply('decline')).status).toBe(200);
  expect(bid.status).toBe('declined');
  expect(bid.revisions).toHaveLength(2);
});
it('rejects an expired offer without notifying or creating an order', async () => {
  bid.expires_at = new Date(0).toISOString();
  expect((await reply('accept')).status).toBe(400);
  expect(bid.status).toBe('expired');
  expect(notify).not.toHaveBeenCalled();
});
it('allows Buy Now with an open offer and releases exactly the expired unpaid hold', async () => {
  const order = await reserveOrder(db, 'guild', 'pair', 'other', null);
  expect(order).toMatchObject({ seller_payout_cents: 71500, platform_fee_cents: 4500 });
  expect((await reply('accept')).status).toBe(409);
  expect(await cancelPending(db, order!)).toBe(true);
  expect(pair.locked_buyer_id).toBeNull();
  expect(rows.market_orders[0].status).toBe('cancelled');
  expect(bid.status).toBe('pending');
});
