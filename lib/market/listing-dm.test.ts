import { flatSevenQuoteMarker } from '@/apps/mobile/lib/separate-shipping';
import { confirmedProposal, reconcileProposals, proposalHistory } from './proposal-history';
import { describe, expect, it, vi } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { validListingDMIdentity, isListingDM, openListingDM, verifyListingDM } from './listing-dm';
import { sellerFallbackDisplayName } from '@/lib/market/seller';
import { loadThreadMessages, findThreadIdByContext } from '@/lib/guild-messaging';
import { threadKind } from '@/apps/mobile/lib/inbox-display';

import { NextRequest } from 'next/server';
import { POST as compose } from '@/app/api/guild/messages/threads/route';
import { POST as send } from '@/app/api/guild/messages/threads/[id]/messages/route';
import { GET as read } from '@/app/api/guild/messages/threads/[id]/route';
import { createNotification } from '@/lib/notifications';
import { sendSms } from '@/lib/twilio';

let viewer: string;
let client: SupabaseClient;
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
vi.mock('@/lib/market/auth', () => ({
  requireMarketUser: async () => ({ tenant: { slug: tenant }, user: { id: viewer } }),
}));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => client }));
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => client }));
vi.mock('@/config/tenants', () => ({ getTenantFromRequestHeaders: () => ({ slug: tenant }) }));
vi.mock('@/lib/notifications', () => ({ createNotification: vi.fn() }));
vi.mock('@/lib/twilio', () => ({ sendSms: vi.fn(), normalizePhone: vi.fn() }));

const listing = '12345678-0000-4000-9000-000000000001';
const listing2 = '12345678-0000-4000-9000-000000000002';
const question = 'fedcba98-0000-4000-9000-000000000003';
const tenant = 'guild';

function fixture() {
  const rows: Record<string, Record<string, any>[]> = {
    market_listings: [listing, listing2].map((id) => ({
      id,
      tenant_slug: tenant,
      status: 'active',
      seller_id: 'seller',
    })),
    users: ['seller', 'a', 'b'].map((id) => ({ id, role: id === 'a' ? 'youth_wrestler' : 'parent' })),
    guild_threads: [
      {
        id: 'public',
        thread_type: 'listing_qa',
        is_public: true,
        listing_id: listing,
        participant_ids: ['seller', 'a', 'b'],
        tenant_slug: tenant,
      },
    ],
    guild_messages: [{ id: question, thread_id: 'public', sender_id: 'a' }],
    athletes: [],
    guild_message_blocks: [],
  };
  const db = {
    auth: { getUser: async () => ({ data: { user: { id: viewer } } }) },
    from(name: string) {
      let data = rows[name];
      return {
        get data() {
          return data;
        },
        single() {
          return this.maybeSingle();
        },
        order() {
          return this;
        },
        neq(key: string, v: unknown) {
          data = data.filter((row) => row[key] !== v);
          return this;
        },
        filter(key: string, op: string, value: string) {
          if (op !== 'not.cs') throw new Error('Unexpected operator');
          return { count: data.filter((row) => !row[key]?.includes(value.slice(1, -1))).length };
        },
        select() {
          return this;
        },
        eq(key: string, v: unknown) {
          data = data.filter((row) => key.split('.').reduce((obj: any, part) => obj?.[part], row) === v);
          return this;
        },
        in(key: string, values: string[]) {
          data = data.filter((row) => values.includes(row[key]));
          return this;
        },
        limit(n: number) {
          return { data: data.slice(0, n) };
        },
        maybeSingle() {
          return { data: data[0] };
        },
        insert(row: Record<string, unknown>) {
          if (name === 'guild_messages') {
            const message = { ...row, id: row.id ?? String(data.length), read_by: [], created_at: new Date().toISOString() };
            data.push(message);
            data = [message];
            return this;
          }
          if (name !== 'guild_threads') throw new Error('Unexpected write');
          if (data.some((r) => r.id === row.id)) return { error: { code: '23505' } };
          data.push(row);
          return { error: null };
        },
      };
    },
  } as unknown as SupabaseClient;
  const open = (actor: string, id = listing, q?: string) => openListingDM(db, tenant, actor, id, q);
  return { db, rows, open };
}

describe('private messages about a pair', () => {
  it('keeps every listing, buyer, public question and offer separate and sends nothing on open', async () => {
    const { rows, open } = fixture();
    const [a, b, c, d] = await Promise.all([open('a'), open('b'), open('a', listing2), open('a')]);
    expect(new Set([a, b, c]).size).toBe(3);
    expect(d).toBe(a);
    expect(await open('seller', listing, question)).toBe(a);
    const chat = rows.guild_threads.find((t) => t.id === a)!;
    expect(chat.participant_ids).toEqual(['a', 'seller']);
    expect(chat.is_public).toBe(false);
    expect(chat.offer_id).toBeNull();
    expect(isListingDM({ ...chat, offer_id: 'actual-offer' } as any)).toBe(false);
    expect(threadKind({ id: a, thread_type: 'listing_dm' })).toContain('Private DM');
    expect(rows.guild_threads).toHaveLength(4);
    expect(rows.guild_threads[0].participant_ids).toEqual(['seller', 'a', 'b']);
    expect(rows.guild_messages).toHaveLength(1);
  });
  it('routes each of two public authors into separate private chats without posting', async () => {
    const { rows, open, db } = fixture();
    const otherQuestion = 'fedcba98-0000-4000-9000-000000000004';
    rows.guild_messages.push({ id: otherQuestion, thread_id: 'public', sender_id: 'b' });
    const a = await open('seller', listing, question);
    const b = await open('seller', listing, otherQuestion);
    expect(a).not.toBe(b);
    expect(rows.guild_threads.find(t => t.id === a)?.participant_ids).toEqual(['a','seller']);
    expect(rows.guild_threads.find(t => t.id === b)?.participant_ids).toEqual(['b','seller']);
    expect(rows.guild_messages).toHaveLength(2);
    const messages = await loadThreadMessages(db, 'public', { marketIdentity: true, nameClient: { from() { throw new Error('No profile lookup'); } } as any });
    expect(messages.map(m => [m.sender_name,m.sender_photo_url])).toEqual([[sellerFallbackDisplayName('a'),null],[sellerFallbackDisplayName('b'),null]]);
  });
  it('only resolves the same-tenant explicitly public listing Q&A', async () => {
    const { rows, db } = fixture();
    expect(await findThreadIdByContext(db, 'listing_qa', { listingId: listing, tenantSlug: tenant })).toBe('public');
    expect(await findThreadIdByContext(db, 'listing_qa', { listingId: listing, tenantSlug: 'other' })).toBeNull();
    rows.guild_threads[0].is_public = false;
    expect(await findThreadIdByContext(db, 'listing_qa', { listingId: listing, tenantSlug: tenant })).toBeNull();
  });
  it('cannot redirect a seller reply to a different shoe, private thread or supplied buyer', async () => {
    const { open, rows } = fixture();
    await expect(open('seller', listing2, question)).rejects.toThrow();
    await expect(open('b', listing, question)).rejects.toThrow();
    await expect(open('seller')).rejects.toThrow();
    rows.guild_threads[0].is_public = false;
    await expect(open('seller', listing, question)).rejects.toThrow();
  });
  it('rejects a wrong audience on reopen or send', async () => {
    const { open, rows, db } = fixture();
    await open('a');
    const chat = rows.guild_threads[1] as Parameters<typeof verifyListingDM>[1];
    await verifyListingDM(db, chat, 'seller');
    expect(await validListingDMIdentity(chat, 'seller')).toBe(true);
    expect(await validListingDMIdentity(chat, 'b')).toBe(false);
    expect(await validListingDMIdentity({ ...chat, is_public: true }, 'seller')).toBe(false);
    expect(await validListingDMIdentity({ ...chat, thread_type: 'offer' }, 'seller')).toBe(false);
    expect(await validListingDMIdentity({ ...chat, listing_id: listing2 }, 'seller')).toBe(false);
    await expect(verifyListingDM(db, chat, 'b')).rejects.toThrow();
    chat.participant_ids.push('b');
    await expect(open('a')).rejects.toThrow();
    await expect(verifyListingDM(db, chat, 'seller')).rejects.toThrow();
  });
  it.each([
    ['seller', 'a'],
    ['a', 'seller'],
  ])('checks blocks again at send time (%s blocks %s)', async (blocker_id, blocked_id) => {
    const { open, rows, db } = fixture();
    await open('a');
    rows.guild_message_blocks.push({ blocker_id, blocked_id });
    await expect(open('a')).rejects.toThrow();
    await expect(
      verifyListingDM(db, rows.guild_threads[1] as Parameters<typeof verifyListingDM>[1], 'a'),
    ).rejects.toThrow();
  });
  it('respects the active listing, collection opt-out, account and tenant', async () => {
    const { open, rows, db } = fixture();
    await expect(open('unknown')).rejects.toThrow();
    await expect(openListingDM(db, 'elsewhere', 'a', listing)).rejects.toThrow();
    rows.market_listings[0].status = 'sold';
    await expect(open('a')).rejects.toThrow();
    Object.assign(rows.market_listings[0], {
      status: 'active',
      listing_type: 'collection',
      accepts_offers: false,
    });
    await expect(open('a')).rejects.toThrow();
  });
});

it('routes buyer and seller replies to the same pair while excluding a third account and public Q&A', async () => {
  const { db, rows } = fixture();
  client = db;
  rows.market_listings[0].model = 'Combat Speed 4';
  rows.users.push({ id: 'staff', role: 'admin' });
  const request = (body: Record<string, unknown>) =>
    new NextRequest('https://example.test/', { method: 'POST', body: JSON.stringify(body) });
  viewer = 'a';
  const result = await compose(request({ listingId: listing }));
  expect(result.status).toBe(200);
  const { id } = await result.json();
  const params = { params: Promise.resolve({ id }) };
  const load = () => read(new NextRequest('https://example.test/'), params);
  const post = (body: string, deliveryChannel = 'in_app') => send(request({ body, deliveryChannel }), params);
  expect(createNotification).not.toHaveBeenCalled();
  expect((await post('Buyer question')).status).toBe(200);
  viewer = 'seller';
  expect(await (await compose(request({ listingId: listing, questionId: question }))).json()).toEqual({ id });
  expect(await (await load()).json()).toMatchObject({
    listing: { id: listing, title: 'Combat Speed 4' },
    is_seller: true,
    unread: 1,
    is_public: false,
    messages: [{ body: 'Buyer question', sender_name: sellerFallbackDisplayName('a'), sender_photo_url: null }],
  });
  expect((await post('Seller answer')).status).toBe(200);
  viewer = 'a';
  expect(await (await load()).json()).toMatchObject({
    is_seller: false,
    unread: 1,
    messages: [{ body: 'Buyer question' }, { body: 'Seller answer' }],
  });
  expect((await post('No SMS', 'sms')).status).toBe(403);
  for (const outsider of ['b', 'staff']) {
    viewer = outsider;
    expect((await load()).status).toBe(403);
    expect((await post('Uninvited')).status).toBe(403);
  }
  viewer = 'a';
  rows.guild_message_blocks.push({ blocker_id: 'seller', blocked_id: 'a' });
  expect((await post('Blocked')).ok).toBe(false);
  expect(rows.guild_messages.map((m) => m.thread_id)).toEqual(['public', id, id]);
  expect(vi.mocked(createNotification).mock.calls.map(([, n]) => n.user_id)).toEqual(['seller', 'a']);
  expect(JSON.stringify(vi.mocked(createNotification).mock.calls.map(([, n]) => n))).not.toMatch(
    /Buyer question|Seller answer/,
  );
  expect(sendSms).not.toHaveBeenCalled();
});

describe('nonbinding cash counter proposal', () => {
  const offerId='12345678-0000-4000-9000-000000000004';
  const requestId='12345678-0000-4000-9000-000000000005';
  const input={offerId,requestId,amountCents:21500,note:'Thanks for the offer'};
  function setup(){
    const {db,rows}=fixture(); client=db; viewer='seller';
    rows.market_offers=[{id:offerId,tenant_slug:tenant,buyer_id:'a',listing_id:listing,status:'pending',expires_at:'2099-01-01T00:00:00Z',offer_type:'cash',market_listings:rows.market_listings[0]}];
    rows.guild_threads.push({id:'offer-thread',thread_type:'offer',is_public:false,listing_id:listing,offer_id:offerId,participant_ids:['a','seller'],tenant_slug:tenant});
    vi.mocked(createNotification).mockClear(); vi.mocked(sendSms).mockClear();
    return rows;
  }
  const post=(id='offer-thread',counterProposal:unknown=input)=>send(new NextRequest('https://example.test/api',{method:'POST',body:JSON.stringify({deliveryChannel:'in_app',counterProposal})}),{params:Promise.resolve({id})});
  it('writes a single private price + note record and retries without touching offer terms or sending SMS', async()=>{
    const rows=setup();const original=structuredClone(rows.market_offers);
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(200);
    expect(rows.guild_messages.filter(x=>x.id===requestId)).toHaveLength(1);
    const body=rows.guild_messages.find(x=>x.id===requestId)?.body;
    expect(body).toContain('$215.00');expect(body).toContain('Thanks for the offer');expect(body).toContain('Buyer-paid tracked shipping');
    expect(rows.market_offers).toEqual(original);expect(createNotification).toHaveBeenCalledTimes(1);expect(sendSms).not.toHaveBeenCalled();
    expect((await post('offer-thread',{...input,amountCents:23000})).status).not.toBe(200);
  });
  it('projects the real handler response immediately on stale cards and reconciles against persisted history after reload', async()=>{
    const rows=setup();
    const offer={id:offerId,thread:'offer-thread',direction:'received',created:'2000-01-01T00:00:00Z',proposals:[] as ReturnType<typeof proposalHistory>};
    const response=await post();
    expect(response.status).toBe(200);
    const {message}=await response.json();
    const confirmed=confirmedProposal(message,offer,'seller',requestId)!;
    expect(confirmed).toMatchObject({id:requestId,price:'$215.00',sentAt:message.created_at});
    expect(confirmedProposal({...message,thread_id:'wrong'},offer,'seller',requestId)).toBeNull();
    expect(confirmedProposal(message,{...offer,direction:'sent'},'seller',requestId)).toBeNull();
    const stale=reconcileProposals([offer,{...offer,id:'other'}],[confirmed],'seller');
    expect(stale[0].proposals).toEqual([{id:requestId,price:'$215.00',sentAt:message.created_at,repliedAt:null}]);
    expect(stale[1].proposals).toEqual([]);
    expect(reconcileProposals([offer],[confirmed],'a')).toEqual([offer]);
    const persisted=proposalHistory(rows.guild_messages as Parameters<typeof proposalHistory>[0],'offer-thread','seller','a',offer.created);
    expect(persisted).toEqual(stale[0].proposals);
    const reloaded={...offer,proposals:persisted};
    expect(reconcileProposals([reloaded],[confirmed],'seller')).toEqual([reloaded]);
    expect(reconcileProposals([offer],[confirmed],'seller')).toEqual([stale[0]]);
    expect(reconcileProposals([{...offer,proposalsUnavailable:true}],[confirmed],'seller')[0].proposals).toEqual(persisted);
    expect(reconcileProposals([{...offer,thread:null}],[confirmed],'seller')[0].proposals).toEqual([]);
    const replied={...reloaded,proposals:persisted.map(p=>({...p,repliedAt:'2026-12-31T12:00:00Z'}))};
    expect(reconcileProposals([replied],[confirmed],'seller')).toEqual([replied]);
    expect((await post()).status).toBe(200);
    expect(rows.guild_messages.filter(m=>m.id===requestId)).toHaveLength(1);
  });
  it.each(['cash','cash_and_trade'])('counters quote-required %s privately with one saved message',async(type)=>{
    const rows=setup();Object.assign(rows.market_offers[0],{status:'countered',message:'GUILD_QUOTE_REQUIRED_V1',offer_type:type});
    const original=structuredClone(rows.market_offers);
    expect((await post()).status).toBe(200);
    expect((await post()).status).toBe(200);
    const saved=rows.guild_messages.filter(x=>x.id===requestId);
    expect(saved).toHaveLength(1);expect(saved[0].body).toContain('$215.00');
    expect(saved[0].body).toContain(type==='cash_and_trade'?'Cash adjustment for the same offered pair':'Item price only');
    expect(rows.market_offers).toEqual(original);expect(createNotification).toHaveBeenCalledTimes(1);expect(sendSms).not.toHaveBeenCalled();
  });
  it('new 7% counter enforces $25 but legacy and mixed counter terms remain intact',async()=>{
    const rows=setup();Object.assign(rows.market_offers[0],{status:'countered',message:flatSevenQuoteMarker,offer_type:'cash'});
    const original=structuredClone(rows.market_offers);
    expect((await post('offer-thread',{...input,amountCents:2499})).status).not.toBe(200);
    expect(rows.guild_messages.filter(x=>x.id===requestId)).toHaveLength(0);
    expect((await post('offer-thread',{...input,amountCents:2500})).status).toBe(200);
    expect((await post('offer-thread',{...input,amountCents:2500})).status).toBe(200);
    expect(rows.guild_messages.filter(x=>x.id===requestId)).toHaveLength(1);
    expect(rows.market_offers).toEqual(original);
    const legacy=setup();Object.assign(legacy.market_offers[0],{status:'countered',message:'GUILD_QUOTE_REQUIRED_V1',offer_type:'cash'});
    expect((await post('offer-thread',{...input,amountCents:2000})).status).toBe(200);
    const mixed=setup();Object.assign(mixed.market_offers[0],{status:'countered',message:'GUILD_QUOTE_REQUIRED_V1',offer_type:'cash_and_trade'});
    expect((await post('offer-thread',{...input,amountCents:100})).status).toBe(200);
  });
  it('rejects public threads, wrong participant, buyer-as-seller, blocked, expired, wrong tenant and invalid quote-like inputs',async()=>{
    const rows=setup();
    expect((await post('public')).status).toBe(403);
    viewer='b';expect((await post()).status).toBe(403);
    viewer='a';expect((await post()).status).toBe(403);
    viewer='seller';rows.guild_message_blocks.push({blocker_id:'a',blocked_id:'seller'});
    expect((await post()).status).not.toBe(200);rows.guild_message_blocks=[];
    rows.market_offers[0].expires_at='2000-01-01T00:00:00Z';expect((await post()).status).not.toBe(200);
    rows.market_offers[0].expires_at='2099-01-01T00:00:00Z';rows.market_offers[0].tenant_slug='other';expect((await post()).status).not.toBe(200);
    rows.market_offers[0].tenant_slug=tenant;expect((await post('offer-thread',{...input,amountCents:-1})).status).not.toBe(200);
    expect((await post('offer-thread',{...input,note:'https://example.test/pay'})).status).not.toBe(200);
    expect(rows.guild_messages).toHaveLength(1);expect(createNotification).not.toHaveBeenCalled();
  });
});
