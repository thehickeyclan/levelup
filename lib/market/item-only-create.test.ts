import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { POST as create } from '@/app/api/market/listings/route';
import { PATCH as edit } from '@/app/api/market/listings/[id]/route';
import { POST as checkout } from '@/app/api/market/checkout/route';
import { POST as offer } from '@/app/api/market/offers/route';
import { listingSummary } from '@/apps/mobile/lib/shoe-wizard';
const f=vi.hoisted(()=>({row:{} as Record<string,unknown>,insert:vi.fn(),write:vi.fn(),reserve:vi.fn(),stripe:vi.fn(),notify:vi.fn(),tenant:'guild'}));
vi.mock('@/lib/market/auth',()=>({requireMarketUser:async()=>({tenant:{slug:f.tenant},user:{id:'synthetic-seller'},role:'parent',supabase:{from:db}})}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({from:db}),createAdminClientIfAvailable:()=>null}));
vi.mock('@/lib/market/catalog-from-listing',()=>({feedListingToCatalog:async()=>{}}));
vi.mock('@/lib/activity-feed/market-listing-post',()=>({createMarketListingActivityPost:vi.fn()}));
vi.mock('@/lib/market/notify-listing-followers',()=>({detectListingFollowEvents:()=>[],notifyListingFollowers:f.notify}));
vi.mock('@/lib/market/notify-seller-drop',()=>({notifySellerDropFollowers:f.notify}));
vi.mock('@/lib/market/listing-mode-guards',async(original)=>({...await original<typeof import('@/lib/market/listing-mode-guards')>(),getListingModeConstraints:async()=>({can_change_mode:true})}));
vi.mock('@/lib/market/reservation',()=>({reserveOrder:f.reserve,orderFields:'id',inventory:vi.fn(),adoptLegacyHold:vi.fn(),cancelPending:vi.fn()}));
vi.mock('@/lib/stripe/webhooks',()=>({getStripeInstance:f.stripe}));
vi.mock('next/headers',()=>({headers:async()=>new Headers({'host':'www.wrestlingguild.com'})}));
function db(table:string){
  let patch:Record<string,unknown>|undefined;
  const q={select:()=>q,eq:()=>q,is:()=>q,order:async()=>({data:[],error:null}),insert:(value:Record<string,unknown>)=>{f.insert(value);f.row={...value,id:'synthetic-pair'};return q;},update:(value:Record<string,unknown>)=>{patch=value;f.write(value);return q;},
  single:async()=>{if(patch)f.row={...f.row,...patch};return {data:f.row,error:null};},maybeSingle:async()=>({data:null,error:null}),then:(resolve:(x:any)=>void)=>resolve({count:3,data:[],error:null})};
  return q;
}
const pair={draft:true,title:'Adidas Combat Speed 4 Marsteller',brand:'Adidas',model:'Combat Speed 4 Marsteller',colorway:'Blue / Black / Solar Green',size:11.5,wear_state:'new_no_box',condition:'new',listing_type:'sell',price_cents:40000,accepts_offers:true};
const req=(body:unknown,method='POST')=>new NextRequest('https://www.wrestlingguild.com/api/fixture',{method,body:JSON.stringify(body)});
beforeEach(()=>{vi.clearAllMocks();f.row={};f.tenant='guild';vi.stubEnv('STRIPE_CHECKOUT_ENABLED','true');});
afterEach(()=>vi.unstubAllEnvs());
it.each([undefined,1000,800,0])('creates synthetic Marsteller without a quote even with old client postage %s',async(shipping_cents)=>{
  expect((await create(req({...pair,shipping_cents}))).status).toBe(200);
  expect(f.insert).toHaveBeenCalledWith(expect.objectContaining({status:'draft',size:11.5,price_cents:40000,shipping_cents:0,wear_state:'new_no_box'}));
  const r=await edit(req({status:'active',price_cents:40000,shipping_cents:1000},'PATCH'),{params:Promise.resolve({id:'synthetic-pair'})});
  expect(r.status).toBe(200);expect(f.write).toHaveBeenCalledWith(expect.objectContaining({status:'active',shipping_cents:0,price_cents:40000}));
  expect(f.notify).not.toHaveBeenCalled();
  expect(listingSummary('sell','400',true,false)).toBe('$400 · Shipping is separate. You’ll see the shipping cost before you pay. · Offers welcome');
});
it('rejects new checkout before any reserve or Stripe initialization',async()=>{
 const r=await checkout(req({listingId:'synthetic-pair',totalCents:40000}));expect(r.status).toBe(409);
 expect((await r.json()).error).toContain('shipping quotes');expect(f.reserve).not.toHaveBeenCalled();expect(f.stripe).not.toHaveBeenCalled();expect(f.write).not.toHaveBeenCalled();
});
it.each(['cash','cash_and_trade'])('rejects new %s offer without writing or sending',async(offerType)=>{
 const r=await offer(req({listingId:'00000000-0000-4000-8000-000000000001',offerType,amountCents:40000,tradeListingId:offerType==='cash_and_trade'?'00000000-0000-4000-8000-000000000002':undefined}));expect(r.status).toBe(409);expect(f.insert).not.toHaveBeenCalled();expect(f.notify).not.toHaveBeenCalled();
});
