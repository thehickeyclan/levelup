import { describe, expect, it, vi } from 'vitest';
import { responseNeeded, loadOfferResponseCount } from './offer-response-count';
import { encodeCounterProposal } from '@/apps/mobile/lib/market-counter-proposal';
import { quoteMarker } from '@/apps/mobile/lib/separate-shipping';
import { GET } from '@/app/api/market/nav-counts/route';
import type { SupabaseClient } from '@supabase/supabase-js';
const auth = vi.hoisted(() => ({ ctx: {} as any }));
vi.mock('@/lib/market/auth', () => ({requireMarketUser: async () => auth.ctx, marketServer: () => ({})}));
const now = Date.parse('2026-12-31T20:00:00Z');
const row = {id:'offer', listing_id:'pair',tenant_slug:'guild',buyer_id:'buyer',status:'countered',offer_type:'cash',message:quoteMarker,created_at:'2026-12-31T19:00:00Z',expires_at:'2027-01-01T19:00:00Z',market_listings:{id:'pair',seller_id:'seller',tenant_slug:'guild',status:'active'}};
const thread={id:'thread',offer_id:'offer',listing_id:'pair',participant_ids:['seller','buyer'],tenant_slug:'guild',is_public:false,thread_type:'offer'};
const proposal={id:'p',thread_id:'thread',sender_id:'seller',body:encodeCounterProposal(3500,''),created_at:'2026-12-31T19:30:00Z'};
const reply={id:'r',thread_id:'thread',sender_id:'buyer',body:'Thanks',created_at:'2026-12-31T19:31:00Z'};
const needed=(owner:string, messages:typeof proposal[]=[], overrides:Partial<typeof row>={}, threads=[thread])=>responseNeeded({...row,...overrides},'guild',owner,now,threads,messages);
describe('distinct private offer response turns',()=>{
  it('moves one count from seller to buyer then back on actual private reply',()=>{
    expect(needed('seller')).toBe(true);expect(needed('buyer')).toBe(false);
    expect(needed('seller',[proposal,proposal])).toBe(false);expect(needed('buyer',[proposal])).toBe(true);
    expect(needed('seller',[proposal,reply])).toBe(true);expect(needed('buyer',[proposal,reply])).toBe(false);
    expect(needed('buyer',[proposal,reply,{...proposal,id:'p2',created_at:'2026-12-31T19:32:00Z'}])).toBe(true);
  });
  it('excludes other accounts, tenants, expired, accepted, withdrawn, declined, unavailable and unmarked counters',()=>{
    expect(needed('stranger',[proposal])).toBe(false);
    expect(needed('seller',[],{tenant_slug:'other'})).toBe(false);
    expect(needed('seller',[],{market_listings:{...row.market_listings,tenant_slug:'other'}})).toBe(false);
    expect(needed('seller',[],{expires_at:new Date(now).toISOString()})).toBe(false);
    for(const status of ['accepted','declined','withdrawn','expired'])expect(needed('seller',[],{status})).toBe(false);
    expect(needed('seller',[],{market_listings:{...row.market_listings,status:'sold'}})).toBe(false);
    expect(needed('seller',[],{message:null})).toBe(false);
  });
  it('does not infer from wrong sender/thread or ambiguous links',()=>{
    expect(needed('buyer',[{...proposal,sender_id:'other'}])).toBe(false);
    expect(needed('buyer',[{...proposal,thread_id:'other'}])).toBe(false);
    expect(needed('seller',[proposal],{},[thread,{...thread,id:'other'}])).toBeNull();
    expect(needed('seller',[proposal],{},[{...thread,is_public:true}])).toBeNull();
  });
  it('counts legacy and trade pending seller response without altering contracts',()=>{
    expect(needed('seller',[],{status:'pending',message:null,offer_type:'trade'})).toBe(true);
    expect(needed('buyer',[],{status:'pending',message:null,offer_type:'trade'})).toBe(false);
  });
  it('executes scoped loader queries, deduplicates and distinguishes errors',async()=>{
    function fixture(fail='') {
      return {from:(table:string)=>{
        let records:any[]=table==='market_offers'?[row,row,{...row,id:'other',tenant_slug:'other'}]:table==='guild_threads'?[thread]:[proposal];
        const val=(r:any,k:string)=>k.split('.').reduce((a,b)=>a?.[b],r);
        const q:any={select:()=>q,eq:(k:string,v:any)=>{records=records.filter(r=>val(r,k)===v);return q;},contains:(k:string,v:any[])=>{records=records.filter(r=>v.every(i=>val(r,k).includes(i)));return q;},in:(k:string,v:any[])=>{records=records.filter(r=>v.includes(val(r,k)));return q;},gt:(k:string,v:any)=>{records=records.filter(r=>val(r,k)>v);return q;},or:()=>q,order:()=>q,range:(a:number,b:number)=>Promise.resolve({data:records.slice(a,b+1),error:fail===table?Error('down'):null})};return q;
      }} as unknown as SupabaseClient;
    }
    expect(await loadOfferResponseCount(fixture(),'guild','buyer',now)).toBe(1);
    expect(await loadOfferResponseCount(fixture(),'guild','seller',now)).toBe(0);
    expect(await loadOfferResponseCount(fixture(),'guild','stranger',now)).toBe(0);
    expect(await loadOfferResponseCount(fixture('guild_messages'),'guild','buyer',now)).toBeNull();
  });
  it('endpoint denies anonymous, wrong account and tenant with private no-store',async()=>{
    auth.ctx={error: new Response(null,{status:401})};
    const req=(owner:string)=>new Request('https://fixture.test/api/market/nav-counts',{headers:{'x-market-count-owner':owner}});
    let res=await GET(req('buyer'));expect(res.status).toBe(401);expect(res.headers.get('cache-control')).toBe('private, no-store');
    auth.ctx={user:{id:'buyer'},tenant:{slug:'guild'},role:'parent'};
    res=await GET(req('seller'));expect(res.status).toBe(403);expect(res.headers.get('cache-control')).toBe('private, no-store');
    auth.ctx.tenant.slug='other';expect((await GET(req('buyer'))).status).toBe(403);
  });
});
