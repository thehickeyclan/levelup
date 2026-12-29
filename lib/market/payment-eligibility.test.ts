import { afterEach, describe, expect, it, vi } from 'vitest';
import { resolvePayoutRecipientId, validOrderRecipient, eligibleTradePair } from './seller';
import { reserveOrder } from './reservation';
import { calcMarketFees } from './fees';
import { POST as fee } from '@/app/api/market/trade/[id]/fee/route';
import { POST as payout } from '@/app/api/admin/market/[orderId]/payout/route';
import { NextRequest } from 'next/server';

const stripe = vi.hoisted(() => vi.fn(() => { throw Error('Unexpected provider call'); }));
vi.mock('@/lib/stripe/webhooks', () => ({ getStripeInstance: stripe }));
vi.mock('next/headers', () => ({ headers: () => new Headers() }));
vi.mock('@/config/tenants', () => ({ getTenantByDomain: () => ({ slug: 'guild' }) }));
vi.mock('@/lib/market/auth', () => ({ requireMarketUser: () => ({ tenant: { slug: 'guild' }, user: { id: 'parent' } }) }));
vi.mock('@/lib/supabase/server', () => ({ createClient: () => ({
  auth: { getUser: () => ({ data: {user:{id:'admin'}} }) },
  from: () => ({ select: () => ({ eq: () => ({ single: () => ({data:{role:'admin'}}) }) }) }),
}) }));
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => db }));

const { feeCents, payoutCents } = calcMarketFees(22500);
const writes = vi.fn();
const db = {
  from(table: string) {
    let key = '';
    return {
      select() { return this; }, is() { return this; },
      update(value: unknown) { writes(table, value); return this; },
      eq(field: string, value: string) { if(field === 'id') key = value; return this; },
      maybeSingle() {
        if (table === 'athletes') {
          if (key === 'coach-error') return {error:{},data:{date_of_birth:'1980-01-01'}};
          return {data:{date_of_birth:key === 'coach' ? '1990-01-01' : key === 'coach-teen' ? '2013-09-12' : key === 'coach-invalid' ? '2001-02-29' : null}};
        }
        if (table === 'users') {
          if (key.startsWith('coach-')) return {data:{role:'coach'}};
          if (key === 'missing') return {data:null};
          if (key === 'error') return {error:{},data:{role:'parent'}};
          return {data:{role: ['linked','teen'].includes(key) ? 'youth_wrestler' : key === 'conflict' ? 'parent' : key}};
        }
        if (table === 'youth_wrestlers') return {data: ['teen','linked','conflict'].includes(key) ? {id:key,parent_id:key==='linked'?'parent':null}:null};
        if (table === 'market_listings') return {data:{seller_id:'teen',listing_type:'sell',price_cents:22500,shipping_cents:0}};
        if (table === 'market_orders') return {data:{seller_id:'teen',payout_recipient_id:'teen',delivered_at:'2026-12-28',stripe_payment_intent_id:'fake',amount_cents:22500,shipping_cents:0,platform_fee_cents:feeCents,seller_payout_cents:payoutCents}};
        if (table === 'market_trades') return {data:{status:'fees_pending',initiator_id:'parent',receiver_id:'teen', initiator_stripe_session_id:'existing'}};
        throw Error('Unexpected access to '+table);
      },
    };
  },
} as unknown as Parameters<typeof resolvePayoutRecipientId>[0];

afterEach(() => {vi.clearAllMocks(); vi.unstubAllEnvs();});
describe('Market payment eligibility', () => {
  it.each(['parent','coach','admin'])('keeps %s self settlement', async role => {
    expect(await validOrderRecipient(db,role,role)).toBe(true);
    expect(await validOrderRecipient(db,role,'other')).toBe(false);
  });
  it.each(['teen','linked','missing','conflict','error','unknown',''])('holds unsupported seller %s', async id => {
    expect(await resolvePayoutRecipientId(db,id)).toBeNull();
    expect(await validOrderRecipient(db,id,null)).toBe(false);
    expect(await validOrderRecipient(db,id,'parent')).toBe(false);
    expect(await eligibleTradePair(db,'parent',id)).toBe(false);
    expect(await eligibleTradePair(db,id,'parent')).toBe(false);
  });
  it.each(['coach-teen','coach-invalid','coach-missing','coach-error'])('holds coach with unsupported age %s',async id=>{
    expect(await resolvePayoutRecipientId(db,id)).toBeNull();
    expect(await validOrderRecipient(db,id,id)).toBe(false);
    expect(await eligibleTradePair(db,id,'parent')).toBe(false);
  });
  it('preserves adult trades',async()=>expect(await eligibleTradePair(db,'parent','coach')).toBe(true));
  it('releases buy now without reserving stock or creating an order',async()=>{
    expect(await reserveOrder(db,'guild','pair','buyer',null)).toBeNull();
    expect(writes).toHaveBeenCalledTimes(2);
    expect(writes).toHaveBeenLastCalledWith('market_listings',{locked_at:null,locked_buyer_id:null});
  });
  it('blocks existing trade fee sessions before Stripe, even for the adult side', async()=>{
    vi.stubEnv('STRIPE_CHECKOUT_ENABLED','true');
    const result = await fee(new NextRequest('https://example.org'),{params:Promise.resolve({id:'swap'})});
    expect(result.status).toBe(409);
    expect(stripe).not.toHaveBeenCalled();
  });
  it('stops a legacy self-targeted youth order before manual payout',async()=>{
    const result=await payout(new NextRequest('https://example.org',{method:'POST',body:JSON.stringify({reference:'test',amountCents:payoutCents})}),{params:Promise.resolve({orderId:'legacy'})});
    expect(result.status).toBe(409);
    expect(stripe).not.toHaveBeenCalled();
    expect(writes).not.toHaveBeenCalled();
  });
});
