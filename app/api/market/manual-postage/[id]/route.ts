import {NextRequest,NextResponse} from 'next/server';
import {requireMarketUser} from '@/lib/market/auth';
import {createAdminClient} from '@/lib/supabase/admin';
import {resolvePayoutRecipientId} from '@/lib/market/seller';
import {manualNewSaleFee} from '@/lib/market/manual/manual-new-sale-fee';
import {manualPostageEnabled} from '@/lib/market/manual-postage-enabled';
import {setDestination,setTaxAddress,requestExactAddress,sellerQuote,releaseExpired,attachTax,view,type Reservation,type ManualRate} from '@/lib/market/manual/manual-postage';

import {reviewed,reservations} from '@/lib/market/manual/adapter';
import {pay} from '@/lib/market/manual/payment';
import {parseAddress,sealAddress,openAddress} from '@/lib/market/manual/manual-address';
const reply=(payload:unknown,status=200)=>NextResponse.json(payload,{status,headers:{'Cache-Control':'private, no-store'}});
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
async function context(params:Promise<{id:string}>) {
  const auth=await requireMarketUser();if(auth.error)return {error:auth.error};
  const {tenant,user}=auth;const {id}=await params;
  if(!manualPostageEnabled(tenant.slug)||!uuid.test(id))return {error:reply({error:'Unavailable'},404)};
  const db=createAdminClient(tenant.slug);
  const {data:offer,error}=await db.from('market_offers').select('id,tenant_slug,buyer_id,amount_cents,status,postage_policy,market_listings!listing_id!inner(id,tenant_slug,seller_id,title)').eq('tenant_slug',tenant.slug).eq('market_listings.tenant_slug',tenant.slug).eq('id',id).eq('postage_policy','manual-v1').maybeSingle();
  const listing=Array.isArray(offer?.market_listings)?offer.market_listings[0]:offer?.market_listings;
  if(error||!offer||!listing||![offer.buyer_id,listing.seller_id].includes(user.id))return {error:reply({error:'Unavailable'},404)};
  // Existing verified adult eligibility; youth/guardian flow intentionally unavailable until verified.
  const [buyer,seller]=await Promise.all([resolvePayoutRecipientId(db,offer.buyer_id),resolvePayoutRecipientId(db,listing.seller_id)]);
  if(!buyer||!seller)return {error:reply({error:'A verified eligible adult account is required.'},403)};
  const actor={tenant:tenant.slug,id:user.id,eligible:true};
  const {data:deal,error:lookup}=await db.from('market_manual_postage_deals').select('state').eq('tenant_slug',tenant.slug).eq('offer_id',id).maybeSingle();
  if(lookup)return {error:reply({error:'Unable to load reservation'},503)};
  return {db,offer,listing,actor,id,deal:deal?.state as Reservation|undefined};
}
function project(c:Exclude<Awaited<ReturnType<typeof context>>,{error:NextResponse}>,state?:Reservation){
  // No ciphertext, address reference, identifiers, provider records, or raw private data leave this endpoint.
  const projection=state?view(state,c.actor,Date.now()):null;
  if(projection) { const {addressRef,...safe}=projection;return reply({title:c.listing.title,role:c.actor.id===c.offer.buyer_id?'buyer':'seller',offerStatus:c.offer.status,deal:{...safe,addressAvailable:!!addressRef,paymentAvailable:['paid','shipped'].includes(state!.stage)||(process.env.GUILD_MANUAL_LIVE_ADMISSION==='approved'&&reviewed.some(p=>p.offer===c.id&&p.until>Date.now()&&p.addressRef===state!.destination?.addressRef))}}); }
  return reply({title:c.listing.title,role:c.actor.id===c.offer.buyer_id?'buyer':'seller',offerStatus:c.offer.status,itemCents:c.offer.amount_cents,deal:null});
}
export async function GET(_req:NextRequest,{params}:{params:Promise<{id:string}>}){
  const c=await context(params);if(c.error)return c.error;
  if(_req.nextUrl?.searchParams.get('address')==='true'){
    if(!c.deal)return reply({error:'Unavailable'},404);
    try{
      if(!view(c.deal,c.actor,Date.now()).addressRef)return reply({error:'Unavailable'},404);
      const {data,error}=await c.db.from('market_manual_postage_deals').select('address_ciphertext').eq('tenant_slug',c.actor.tenant).eq('offer_id',c.id).maybeSingle();
      if(error||!data?.address_ciphertext)return reply({error:'Unavailable'},404);
      return reply({address:openAddress(c.deal,c.actor,data.address_ciphertext,process.env.GUILD_MANUAL_ADDRESS_KEY,Date.now())});
    }catch{return reply({error:'Unavailable'},404);}
  }
  return project(c,c.deal);
}
export async function POST(req:NextRequest,{params}:{params:Promise<{id:string}>}){
  const c=await context(params);if(c.error)return c.error;
  if(req.headers.get('origin')!=='https://www.wrestlingguild.com')return reply({error:'Unavailable'},403);
  const body=await req.json().catch(()=>null);if(!body||typeof body.action!=='string')return reply({error:'Invalid action'},400);
  try{
    if(body.action==='reserve'){
      if(!reservations.some(p=>p.offer===c.id&&p.seller===c.actor.id&&p.until>Date.now()))return reply({error:'Reservation unavailable.'},409);
      if(c.actor.id!==c.listing.seller_id)return reply({error:'Unavailable'},403);
      const {data,error}=await c.db.rpc('market_manual_reserve',{p_tenant:c.actor.tenant,p_offer:c.id,p_actor:c.actor.id,p_fee:manualNewSaleFee(Number(c.offer.amount_cents))});
      if(error)return reply({error:'Unable to reserve. Refresh and check availability.'},409);
      return project(c,data as Reservation);
    }
    const r=c.deal,revision=Number(body.revision),now=Date.now();
    if(!r||!Number.isSafeInteger(revision)||(revision!==r.revision&&!(body.action==='checkout'&&r.stage==='checkout_pending'&&revision===r.revision-1)))return reply({error:'Reload reservation'},409);
    let next:Reservation;let ciphertext:string|null=null;
    if(body.action==='destination'){
      // ZIP/city/state only. Never accept raw full address via this endpoint.
      if(typeof body.city!=='string'||typeof body.state!=='string'||typeof body.zip!=='string')return reply({error:'Enter ZIP, city and state'},400);
      next=setDestination(r,c.actor,revision,{city:body.city,state:body.state,zip:body.zip},now);
    }else if(body.action==='quote'){
      if(typeof body.service!=='string'||typeof body.cents!=='number'||body.attested!==true)return reply({error:'Enter actual tracked postage'},400);
      next=sellerQuote(r,c.actor,revision,{carrier:body.carrier,source:body.source,service:body.service,cents:body.cents,tracked:true,sellerAttested:true,expiresAt:now+86400000} as ManualRate,now);
    }else if(body.action==='request-exact-address'){
      if(!process.env.GUILD_MANUAL_ADDRESS_KEY)return reply({error:'Private address storage unavailable.'},503);
      next=requestExactAddress(r,c.actor,revision,now);
      if(next===r)return project(c,r);
    }else if(body.action==='address'){
      if(c.actor.id!==r.buyerId||body.consent!==true)return reply({error:'Explicit destination permission required.'},403);
      if(!process.env.GUILD_MANUAL_ADDRESS_KEY)return reply({error:'Private address storage unavailable.'},503);
      const address=parseAddress(body.address);
      const exact=body.shareWithSeller===true;
      if(!r.destination||address.zip!==r.destination.zip||address.state!==r.destination.state||address.city.toLowerCase()!==r.destination.city.toLowerCase())return reply({error:'Destination changed. Share the new city and ZIP to request a new quote.'},409);
      const sealed=sealAddress(address,{tenant:r.tenant,offerId:r.offerId,buyerId:r.buyerId},process.env.GUILD_MANUAL_ADDRESS_KEY);
      ciphertext=sealed.ciphertext;
      const d={...r.destination,addressRef:sealed.ref,allowSellerBeforePayment:exact};
      if(exact){if(!r.exactAddressRequested||r.stage!=='quote')return reply({error:'Seller has not requested an exact address.'},409);next=setDestination(r,c.actor,revision,d,now);}
      else next=setTaxAddress(r,c.actor,revision,d,now);
    }else if(body.action==='tax'||body.action==='checkout'){
      if(c.actor.id!==r.buyerId)return reply({error:'Unavailable'},403);
      const result=await pay(req,{params},body);
      if(!result.ok||body.action==='checkout')return result;
      const updated=await context(params);
      if(updated.error)return updated.error;
      return project(updated,updated.deal);
    }else if(body.action==='ship'||body.action==='receipt'){
      const result=await c.db.rpc('market_manual_fulfill',{p_tenant:c.actor.tenant,p_offer:c.id,p_actor:c.actor.id,p_revision:revision,p_action:body.action,p_tracking:body.action==='ship'?body.tracking:null});
      if(result.error)return reply({error:'This action is unavailable.'},409);
      return project(c,result.data as Reservation);
    }else if(body.action==='expire'){
      if(r.stage==='checkout_pending')return reply({error:'Please refresh your order.'},409);
      next=releaseExpired(r,now,'none');
    }else return reply({error:'This step is unavailable.'},503);
    const {data,error}=await c.db.rpc('market_manual_advance',{p_tenant:c.actor.tenant,p_offer:c.id,p_actor:c.actor.id,p_expected:revision,p_next:next,p_address:ciphertext});
    if(error)return reply({error:'Reservation changed. Reload and try again.'},409);
    return project(c,data as Reservation);
  }catch{return reply({error:'This step is unavailable or expired. Review the current reservation.'},409);}
}
