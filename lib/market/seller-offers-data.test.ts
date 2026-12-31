import { describe, expect, it } from 'vitest';
import { fetchInbox } from './seller-offers-data';
import { encodeCounterProposal } from '@/apps/mobile/lib/market-counter-proposal';
import type { SupabaseClient } from '@supabase/supabase-js';

const listingId = '12345678-1234-4123-8123-123456789abc';
const tenant = 'demo';
const listing = {
  id: listingId,
  seller_id: 'seller',
  tenant_slug: tenant,
  status: 'active',
  brand: 'Example',
  model: 'Demo',
  price_cents: 5500,
  market_listing_images: [{ public_url: 'photo', display_order: 0 }],
};
const row = {
  id: 'offer',
  tenant_slug: tenant,
  listing_id: listingId,
  buyer_id: 'buyer',
  status: 'accepted',
  trade_listing_id: 'swap',
  market_listings: listing,
  market_orders: {
    id: 'order',
    status: 'pending_payment',
    buyer_id: 'buyer',
    seller_id: 'seller',
    listing_id: listingId,
    tenant_slug: tenant,
  },
  market_trades: {
    id: 'trade',
    status: 'fees_pending',
    initiator_id: 'buyer',
    receiver_id: 'seller',
    initiator_listing_id: 'swap',
    receiver_listing_id: listingId,
    tenant_slug: tenant,
  },
};
const thread = {
  id: 'thread',
  offer_id: 'offer',
  listing_id: listingId,
  thread_type: 'offer',
  participant_ids: ['buyer', 'seller'],
  tenant_slug: tenant,
  is_public: false,
};

// Deliberately return unfiltered fixture rows so the post-query guards are exercised too.
function fixture(offer: unknown = row, chat: unknown = thread) {
  const calls: unknown[] = [];
  const db = {
    from(table: string) {
      const data = table === 'market_offers' ? [offer] : table === 'guild_threads' ? [chat] : [];
      return {
        select() {
          return this;
        },
        eq(k: string, v: unknown) {
          calls.push([table, k, v]);
          return this;
        },
        in() {
          return this;
        },
        order() {
          return this;
        },
        range() {
          return this;
        },
        then(resolve: (r: unknown) => void) {
          resolve({ data });
        },
      };
    },
  } as unknown as SupabaseClient;
  return { db, calls };
}
describe('Offers inbox privacy', () => {
  it('intersects the filter with seller and tenant on the server', async () => {
    const { db, calls } = fixture();
    const [result] = await fetchInbox(db, tenant, 'seller', 'received', listingId);
    expect(calls).toContainEqual(['market_offers', 'market_listings.seller_id', 'seller']);
    expect(calls).toContainEqual(['market_offers', 'listing_id', listingId]);
    expect(calls).toContainEqual(['market_offers', 'tenant_slug', tenant]);
    expect(calls).toContainEqual(['market_offers', 'market_listings.tenant_slug', tenant]);
    expect(calls).toContainEqual(['guild_threads', 'is_public', false]);
    expect(result.thread).toBe('thread');
    expect(result.order).toEqual({ id: 'order', status: 'pending_payment' });
    expect(result.deal).toEqual({ id: 'trade', status: 'fees_pending' });
    expect(result.pair).not.toHaveProperty('seller_id');
  });
  it('reads persisted proposals for either exact participant, never sends raw notes or cross-thread messages', async () => {
    const created_at='2026-12-30T20:00:00Z';
    const sent='2026-12-30T20:01:00Z';
    const rowWithCash={...row,offer_type:'cash',created_at};
    const {db}=fixture(rowWithCash);
    const scopes: unknown[]=[];
    const reader={from(table:string){expect(table).toBe('guild_messages'); return {
      select(){return this;}, in(k:string,v:unknown){scopes.push([k,v]);return this;},
      order(){return this;},range(){return this;},then(resolve:(x:unknown)=>void){resolve({data:[
        {id:'p',thread_id:'thread',sender_id:'seller',created_at:sent,body:encodeCounterProposal(15000,'Private note')},
        {id:'other',thread_id:'wrong',sender_id:'seller',created_at:sent,body:encodeCounterProposal(99900,'Other note')},
      ]});}
    };}} as unknown as SupabaseClient;
    for (const [viewer,direction] of [['seller','received'],['buyer','sent']] as const) {
      const [offer]=await fetchInbox(db,tenant,viewer,direction,undefined,reader);
      expect(offer.proposals).toEqual([{id:'p',price:'$150.00',sentAt:sent,repliedAt:null}]);
      expect(JSON.stringify(offer)).not.toContain('Private note');
    }
    expect(scopes).toEqual([['thread_id',['thread']],['thread_id',['thread']]]);
    expect(await fetchInbox(db,tenant,'stranger','sent',undefined,reader)).toEqual([]);
  });
  it('excludes wrong owners, malformed filters and unrelated tenants', async () => {
    const { db } = fixture();
    expect(await fetchInbox(db, tenant, 'stranger', 'received', listingId)).toEqual([]);
    expect(await fetchInbox(db, tenant, 'stranger', 'sent')).toEqual([]);
    expect(await fetchInbox(db, tenant, 'seller', 'received', 'bad')).toEqual([]);
    expect(await fetchInbox(db, 'another', 'buyer', 'sent')).toEqual([]);
  });
  it('does not reveal a private pair or nonparticipant order and trade fields', async () => {
    const { db } = fixture({
      ...row,
      market_listings: { ...listing, status: 'archived' },
      market_orders: { ...row.market_orders, buyer_id: 'other' },
      market_trades: { ...row.market_trades, tenant_slug: 'elsewhere' },
    });
    const [result] = await fetchInbox(db, tenant, 'buyer', 'sent');
    expect(result.pair.status).toBe('unavailable');
    expect(result.pair.image).toBeNull();
    expect(result.pair.model).toBeUndefined();
    expect(result.order).toBeNull();
    expect(result.deal).toBeNull();
  });
  it('keeps the checkout link when the listing is reserved and blocks public or unrelated threads', async () => {
    for (const chat of [
      { ...thread, is_public: true },
      { ...thread, participant_ids: ['buyer', 'someone'] },
    ]) {
      const { db } = fixture({ ...row, market_listings: { ...listing, status: 'pending_sale' } }, chat);
      const [result] = await fetchInbox(db, tenant, 'buyer', 'sent');
      expect(result.thread).toBeNull();
      expect(result.order?.id).toBe('order');
      expect(result.pair.image).toBeNull();
    }
  });
});
