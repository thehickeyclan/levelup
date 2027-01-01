import {describe,it,expect,vi} from 'vitest';
import Stripe from 'stripe';
import {quote,sessionRequest,verifyCalculation,settlement,signed,reviewed,verifySession,type Deal,type Clearance} from './adapter';
import {NextRequest} from 'next/server';
const now=Date.now(),until=now+3600000;
const p:Clearance={decisionId:'fixture',originCertificate:'fixture',nexusReview:'fixture',destinationReview:'fixture',effective:now-1000,until,state:'OR',seller:'s',recipient:'acct_seller',account:'acct_platform',processorCeilingCents:380,offer:'f',addressRef:'ref',revision:3};
const r:Deal={tenant:'guild',policy:'manual-postage-v1',feePolicy:'guild-sale-flat7-v1',buyerId:'b',sellerId:'s',offerId:'f',stage:'checkout_pending',revision:4,orderId:'o',deadline:until,reservationExpiresAt:until,destination:{state:'OR',zip:'97201',city:'Portland',addressRef:'ref'},rate:{carrier:'USPS',tracked:true,sellerAttested:true,cents:845,expiresAt:until},tax:{addressRef:'ref',calculationId:'taxcalc_fixture',cents:0,itemCents:10000,postageCents:845,expiresAt:until,currency:'USD',revision:2},itemCents:10000,totalCents:10845,platformFeeCents:700};
const order={expires_at:new Date(until).toISOString(),id:'o',confirmed_revision:3,session_id:'cs_live_fixture',offer_id:'f',payment_id:'pi_fixture',tax_transaction_id:'tax_fixture',item_cents:10000,postage_cents:845,fee_cents:700,total_cents:10845,tax_cents:0,seller_proceeds_cents:10145,status:'paid'};
const ch={id:'ch_fixture',livemode:true,paid:true,captured:true,currency:'usd',payment_intent:'pi_fixture',amount_captured:10845,amount:10845,amount_refunded:10845,refunded:true,balance_transaction:{currency:'usd',amount:10845,fee:345,net:10500,source:'ch_fixture'}};
const s={expires_at:Math.floor(until/1000),id:'cs_live_fixture',mode:'payment',currency:'usd',amount_total:10845,metadata:{order_id:'o',offer_id:'f',manual_postage:'guild-live-v1',revision:'4'},livemode:true,payment_status:'paid',status:'complete',payment_intent:'pi_fixture'};
const stripe=new Stripe('sk_test_fixture'),secret='whsec_synthetic';
const raw=JSON.stringify({id:'evt_test',type:'charge.refunded',livemode:true,data:{object:{...ch,object:'charge',metadata:s.metadata}}});
const sig=(payload:string)=>stripe.webhooks.generateTestHeaderString({payload,secret});
describe('isolated hosted adapter',()=>{
 it('has no production clearances',()=>expect(reviewed).toHaveLength(0));
 it.each([{state:'DE'},{state:'NH'},{state:'NC'},{nexusReview:''},{destinationReview:''},{originCertificate:''},{effective:until},{until:now},{seller:'other'},{addressRef:'changed'},{revision:4},{processorCeilingCents:700}])('blocks incomplete or mismatched evidence %o',patch=>expect(()=>quote(r,{...p,...patch} as Clearance,now)).toThrow());
 it('retains item-only fee, distinct shipping and actual processor reconciliation',()=>{
   expect(quote(r,p,now)).toMatchObject({total:10845,seller:10145,fee:700});
   expect(sessionRequest(r,p,now).line_items?.map(l=>l.price_data?.unit_amount)).toEqual([10000,845]);
   expect(settlement(order,ch as any,'pi_fixture')).toEqual({seller:10145,processor:345,contribution:355});
   expect(()=>settlement(order,ch as any,'pi_other')).toThrow();
   expect(()=>quote({...r,platformFeeCents:759},p,now)).toThrow();
   expect(()=>quote({...r,rate:{...r.rate,cents:0}},p,now)).toThrow();
   expect(()=>verifySession({...s,livemode:false} as any,'o','f',10845)).toThrow();
 });
 it('allows retrieval, never fresh creation, inside 30 minutes',()=>{
   expect(()=>sessionRequest(r,p,until-30000)).toThrow();
   expect(quote({...r,sessionId:s.id},p,until-30000).total).toBe(10845);
 });
 it('checks explicit line, jurisdiction, destination and nonempty zero evidence',()=>{
   const c:any={id:r.tax.calculationId,expires_at:Math.floor(until/1000),livemode:true,currency:'usd',amount_total:10845,tax_amount_exclusive:0,tax_amount_inclusive:0,customer_details:{address_source:'shipping',address:{country:'US',state:'OR',city:'Portland',postal_code:'97201',line1:'test'}},line_items:{has_more:false,data:[{reference:'f',quantity:1,livemode:true,amount:10000,amount_tax:0,tax_code:'txcd_30021000',tax_behavior:'exclusive'}]},shipping_cost:{amount:845,amount_tax:0,tax_code:'txcd_92010001',tax_behavior:'exclusive'},tax_breakdown:[{amount:0,inclusive:false,taxability_reason:'not_subject_to_tax',tax_rate_details:{country:'US',state:'OR'}}]};
   verifyCalculation(r,c,c.expires_at);
   for(const tax_breakdown of [[],[{...c.tax_breakdown[0],amount:800}],[{...c.tax_breakdown[0],taxability_reason:'not_collecting'}]])expect(()=>verifyCalculation(r,{...c,tax_breakdown},c.expires_at)).toThrow();
 });
 it('checks signature over raw bytes and rejects wrong mode and Connect events',()=>{
   expect(signed(stripe,raw,sig(raw),secret).id).toBe('evt_test');
   expect(()=>signed(stripe,raw+' ',sig(raw),secret)).toThrow();
   for(const patch of [{livemode:false},{account:'acct_other'}]){
     const value=JSON.stringify({...JSON.parse(raw),...patch});expect(()=>signed(stripe,value,sig(value),secret)).toThrow();
   }
 });
 it('exercises signed full refund handler and retry with fake transports only',async()=>{
   const rpc=vi.fn(async()=>({error:null,data:true})),reverse=vi.fn(async()=>({type:'reversal',id:'tax_reverse',reference:'guild-live-reverse-o',currency:'usd',livemode:true,reversal:{original_transaction:'tax_fixture'}}));
   const db:any={rpc,from:()=>db,select:()=>db,eq:()=>db,single:async()=>({data:order})};
   let refunded=10845;
   const client={webhooks:stripe.webhooks,checkout:{sessions:{retrieve:async()=>s}},paymentIntents:{retrieve:async()=>({livemode:true,status:'succeeded',metadata:s.metadata,amount_received:10845,currency:'usd',latest_charge:ch.id})},charges:{retrieve:async()=>({...ch,amount_refunded:refunded})},tax:{transactions:{createReversal:reverse}}};
   vi.doMock('./runtime',()=>({runtime:()=>({stripe:client,secret}),bind:async()=>db}));
   const {POST}=await import('@/app/api/market/manual-postage/webhook/route');
   const send=()=>POST(new NextRequest('https://example.invalid/',{method:'POST',body:raw,headers:{'stripe-signature':sig(raw)}}));
   for(let i=0;i<2;i++)expect((await send()).status).toBe(200);
   expect(reverse.mock.calls[0]).toEqual(reverse.mock.calls[1]);
   expect(rpc).toHaveBeenCalledWith('market_manual_live_event',expect.objectContaining({p_event:'evt_test',p_tax_ref:'tax_reverse',p_kind:'refunded'}));
   refunded=500;expect((await send()).status).toBe(503);expect(rpc).toHaveBeenCalledWith('guild_live_receipt',expect.objectContaining({p_hold:true}));expect(reverse).toHaveBeenCalledTimes(2);
 });
});

it('signed completion recovers a missing attachment, records processor evidence, and replay does not repeat tax',async()=>{
 vi.resetModules();
 const payload=JSON.stringify({id:'evt_completed',type:'checkout.session.completed',livemode:true,data:{object:{...s,object:'checkout.session'}}});
 let attached=false,paid=false;
 const calls:string[]=[];
 const rpc=vi.fn(async(name:string,args:Record<string,unknown>)=>{
   calls.push(name);
   if(name==='market_manual_attach_live_session'){
     attached=args.p_session===s.id;
     return {data:{sessionId:s.id}};
   }
   if(name==='guild_live_receipt')return {data:args.p_processor===345};
   if(name==='market_manual_live_event'){
     attached=args.p_session===s.id;paid=attached&&args.p_kind==='paid'&&args.p_tax_ref==='tax_fixture';return {error:!paid};
   }
   throw Error();
 });
 const db:any={rpc,from:()=>db,select:()=>db,eq:()=>db,single:async()=>({data:{...order,status:paid?'paid':'pending_payment',session_id:attached?s.id:null,payment_id:paid?'pi_fixture':null,tax_transaction_id:paid?'tax_fixture':null}})};
 const record=vi.fn(async()=>({type:'transaction',id:'tax_fixture',reference:'guild-live-o',currency:'usd',livemode:true}));
 const client={webhooks:stripe.webhooks,checkout:{sessions:{retrieve:async()=>s}},paymentIntents:{retrieve:async()=>({livemode:true,status:'succeeded',metadata:s.metadata,amount_received:10845,currency:'usd',latest_charge:ch.id})},charges:{retrieve:async()=>({...ch,refunded:false,amount_refunded:0})},tax:{transactions:{createFromCalculation:record}}};
 vi.doMock('./runtime',()=>({runtime:()=>({stripe:client,secret,account:'acct_platform'}),bind:async()=>db}));
 const {POST}=await import('@/app/api/market/manual-postage/webhook/route');
 const send=()=>POST(new NextRequest('https://example.invalid/',{method:'POST',body:payload,headers:{'stripe-signature':sig(payload)}}));
 expect((await send()).status).toBe(200);
 expect(calls).toEqual(['guild_live_receipt','market_manual_live_event']);
 expect((await send()).status).toBe(200);
 expect(record).toHaveBeenCalledOnce();
 expect(paid).toBe(true);
});
