import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as offer } from '@/app/api/market/offers/route';
import { POST as respond } from '@/app/api/market/offers/[id]/respond/route';
import { PATCH as withdraw } from '@/app/api/market/offers/[id]/route';
import { quoteRequired, displayQuoteNote, wasQuoteProposal, offerFeeVersion,quoteNote } from '@/apps/mobile/lib/separate-shipping';
import { canAccept, offerStatus,terms,type Offer } from './offer-inbox';
const f=vi.hoisted(()=>({row:null as any,actor:'buyer',reserve:vi.fn(),notify:vi.fn(),thread:vi.fn(async()=> 'thread'),sms:vi.fn(),writes:[] as any[],tenant:'guild'}));
vi.mock('@/lib/market/auth',()=>({requireMarketUser:async()=>({tenant:{slug:f.tenant},user:{id:f.actor},supabase:{from:db}})}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({from:db})}));
vi.mock('@/lib/market/reservation',()=>({reserveOrder:f.reserve,inventory:async()=>[],cancelPending:vi.fn(),release:vi.fn()}));
vi.mock('@/lib/notifications',()=>({createNotification:f.notify}));
vi.mock('@/lib/guild-messaging',()=>({findOrCreateThread:f.thread}));
vi.mock('@/lib/twilio',()=>({normalizePhone:()=>null,sendSms:f.sms}));
vi.mock('@/lib/email/send-transactional',()=>({sendTransactionalEmail:vi.fn()}));
const listingId='00000000-0000-4000-8000-000000000001', tradeId='00000000-0000-4000-8000-000000000002';
const listing={id:listingId,tenant_slug:'guild',seller_id:'seller',status:'active',listing_type:'sell',price_cents:40000,accepts_offers:true,open_to_trade:true,locked_buyer_id:null,shipping_cents:0,title:'Synthetic Marsteller'};
function db(table:string){
 let filters:Record<string,any>={}, insert:any, patch:any;
 const q:any={select:()=>q,eq:(k:string,v:any)=>{filters[k]=v;return q;},or:()=>q,lt:()=>q,gt:()=>q,limit:()=>q,in:()=>q,order:()=>q,insert:(v:any)=>{insert=v;return q;},update:(v:any)=>{patch=v;return q;},
 single:async()=>{if(insert){f.row={...insert,id:'offer',market_listings:listing};f.writes.push(insert);return {data:{id:'offer'},error:null};}return {data: listing,error:null};},
 maybeSingle:async()=>{if(table==='market_listings')return {data:{...listing,id:tradeId,seller_id:'buyer'},error:null};if(table==='users')return {data:null,error:null};if(table==='market_offers'){if(filters.tenant_slug!==f.tenant||f.tenant!=='guild')return {data:null,error:null};if(patch&&f.row){f.row={...f.row,...patch};f.writes.push(patch);}return {data:f.row,error:null};}return {data:null,error:null};},
 then:(resolve:any)=>resolve({data:[],error:null})};return q;
}
const req=(body:any,method='POST')=>new NextRequest('https://example.test/fixture',{method,body:JSON.stringify(body)});
const params={params:Promise.resolve({id:'offer'})};
beforeEach(()=>{vi.clearAllMocks();f.row=null;f.actor='buyer';f.tenant='guild';f.writes=[]});
it.each(['cash','cash_and_trade'])('durable private %s, no acceptance, no order',async offerType=>{
 const body={listingId,offerType,amountCents:40000,message:'Synthetic note',...(offerType==='cash_and_trade'?{tradeListingId:tradeId}:{})};
 const r=await offer(req(body));expect(r.status).toBe(201);expect(await r.json()).toMatchObject({offerId:'offer',threadId:'thread',quoteRequired:true});
 expect(f.row).toMatchObject({amount_cents:40000,status:'countered',buyer_id:'buyer',tenant_slug:'guild'});
 expect(offerFeeVersion(f.row.status,f.row.message,f.row.offer_type)).toBe(offerType==='cash'?'guild-sale-flat7-v1':'legacy-tier');
 expect(quoteRequired(f.row.status,f.row.message)).toBe(true);expect(displayQuoteNote(f.row.message)).toBe('Synthetic note');
 expect(f.thread).toHaveBeenCalledWith(expect.anything(),expect.objectContaining({participantIds:['buyer','seller'],offerId:'offer',tenantSlug:'guild'}));
 const retry=await offer(req(body));expect(retry.status).toBe(200);expect(f.writes).toHaveLength(1);expect(f.notify).toHaveBeenCalledTimes(1);
 f.actor='other';expect((await respond(req({action:'accept'}),params)).status).toBe(403);
 f.actor='seller';expect((await respond(req({action:'accept'}),params)).status).toBe(409);
 expect(f.reserve).not.toHaveBeenCalled();expect(f.writes).toHaveLength(1);
 expect((await respond(req({action:'decline'}),params)).status).toBe(200);expect(f.row.status).toBe('declined');expect(wasQuoteProposal(f.row.status,f.row.message)).toBe(true);
});
it('legacy pending is distinct; marked live and elapsed states never allow acceptance',()=>{
 const o={status:'countered',quoteRequired:true,expires:new Date(Date.now()+60000).toISOString(),direction:'received',pair:{status:'active'}} as Offer;
 expect(offerStatus(o,Date.now())).toBe('pending');expect(canAccept(o,Date.now())).toBe(false);
 expect(offerStatus(o,Date.now()+120000)).toBe('expired');expect(quoteRequired('pending','GUILD_QUOTE_REQUIRED_V1')).toBe(false);
});

it('new cash $24.99 rejected, $25 accepted; old client cannot spoof fee policy',async()=>{
 const body={listingId,offerType:'cash',amountCents:2499,message:'Test',fee_version:'legacy-tier'};
 expect((await offer(req(body))).status).toBe(400);expect(f.row).toBeNull();expect(f.notify).not.toHaveBeenCalled();
 const result=await offer(req({...body,amountCents:2500}));expect(result.status).toBe(201);expect(await result.json()).toMatchObject({fee_version:'guild-sale-flat7-v1'});
 expect(offerFeeVersion(f.row.status,f.row.message,f.row.offer_type)).toBe('guild-sale-flat7-v1');
});
it('retry of existing V1 proposal below $25 keeps original terms without rewrite',async()=>{
 f.row={id:'offer',listing_id:listingId,buyer_id:'buyer',tenant_slug:'guild',status:'countered',offer_type:'cash',amount_cents:2000,message:quoteNote('Old note'),expires_at:new Date(Date.now()+60000).toISOString()};
 const result=await offer(req({listingId,offerType:'cash',amountCents:2000,message:'Old note'}));
 expect(result.status).toBe(200);expect(await result.json()).toMatchObject({fee_version:'legacy-tier',existing:true});
 expect(f.writes).toHaveLength(0);expect(f.notify).not.toHaveBeenCalled();
});
it('cash-plus-trade keeps $1 minimum and existing rates',async()=>{
 const result=await offer(req({listingId,offerType:'cash_and_trade',tradeListingId:tradeId,amountCents:100}));
 expect(result.status).toBe(201);expect(await result.json()).toMatchObject({fee_version:'legacy-tier'});
});

it.each([
 ['cash',quoteNote('old'),null],
 ['cash',quoteNote('flat','guild-sale-flat7-v1'),null],
 ['cash_and_trade',quoteNote(null),null],
 ['cash',null,'manual-v1'],
])('rejects inconsistent pending %s before legacy reservation %s %s',async(offer_type,message,postage_policy)=>{
 f.actor='seller';
 f.row={id:'offer',tenant_slug:'guild',buyer_id:'buyer',listing_id:listingId,market_listings:listing,
   amount_cents:40000,status:'pending',offer_type,message,postage_policy,expires_at:new Date(Date.now()+60000).toISOString()};
 expect((await respond(req({action:'accept'}),params)).status).toBe(409);
 expect(f.reserve).not.toHaveBeenCalled();expect(f.writes).toHaveLength(0);
 expect(f.notify).not.toHaveBeenCalled();expect(f.sms).not.toHaveBeenCalled();
});
