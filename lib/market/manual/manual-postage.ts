// Reservation transitions from the isolated manual postage candidate.
// Server adapter MUST load authorization, eligibility, immutable offer and verified tax from trusted storage;
// apply compare-and-swap, inventory lock, outbox and order/session uniqueness in one DB transaction.
export type Actor = {tenant:string; id:string; eligible:boolean};
export type Stage = 'destination'|'quote'|'tax'|'payment'|'checkout_pending'|'paid'|'shipped'|'delivered'|'completed'|'payout_recorded'|'refunded'|'disputed'|'expired';
export type ManualRate = {carrier:'USPS'|'UPS'|'FedEx'; source:'carrier'|'Pirate Ship'; service:string; cents:number; tracked:true; sellerAttested:true; expiresAt:number};
export type Destination = {city:string; state:string; zip:string; addressRef?:string; allowSellerBeforePayment?:boolean};
export type VerifiedTax = {calculationId:string; addressRef:string; revision:number; itemCents:number; postageCents:number; cents:number; expiresAt:number; currency:'USD'};
export type Reservation = {
  policy:'manual-postage-v1'; tenant:string; id:string; offerId:string; listingId:string; buyerId:string; sellerId:string;
  itemCents:number; platformFeeCents:number; feePolicy:string; revision:number; stage:Stage; deadline:number; reservationExpiresAt:number; exactAddressRequested?:boolean;
  destination?:Destination; rate?:ManualRate; tax?:VerifiedTax; totalCents?:number;
  orderId?:string; sessionId?:string; paymentId?:string; payoutReference?:string; tracking?:{carrier:ManualRate['carrier']; number:string};
};
const DAY=24*60*60*1000; // Proposed 24h per stage; owner terms and operational expiry job required.
const amount=(n:number)=>Number.isSafeInteger(n)&&n>=0&&n<=2147483647;
const check=(ok:boolean,message:string)=>{if(!ok)throw Error(message);};
function role(r:Reservation,a:Actor){check(a.tenant===r.tenant&&a.eligible,'Unavailable');if(a.id===r.buyerId)return 'buyer';if(a.id===r.sellerId)return 'seller';throw Error('Unavailable');}
function action(r:Reservation,a:Actor,expected:number,who:'buyer'|'seller',now:number,stages:Stage[]){
  check(role(r,a)===who,'Unavailable');check(r.revision===expected,'Reload current reservation');
  check(r.deadline>now&&stages.includes(r.stage),'This step is unavailable or expired');
}
function advance(r:Reservation,updated:Partial<Reservation>):Reservation{return {...r,...updated,revision:r.revision+1};}
export function reserve(input:{
  policy:'manual-postage-v1'|'legacy';tenant:string;id:string;offerId:string;listingId:string;buyerId:string;sellerId:string;
  itemCents:number;platformFeeCents:number;feePolicy:string;originalExpiresAt:number; actor:Actor; buyerEligible:boolean; now:number
}):Reservation {
  check(input.policy==='manual-postage-v1','Legacy offer terms cannot change');
  check(input.actor.tenant===input.tenant&&input.actor.id===input.sellerId&&input.actor.eligible&&input.buyerEligible&&input.buyerId!==input.sellerId,'Unavailable');
  check(!!input.id&&!!input.offerId&&!!input.listingId&&!!input.feePolicy&&amount(input.itemCents)&&input.itemCents>0&&amount(input.platformFeeCents)&&input.platformFeeCents<=input.itemCents&&input.originalExpiresAt>input.now,'Invalid offer');
  const {tenant,id,offerId,listingId,buyerId,sellerId,itemCents,platformFeeCents,feePolicy}=input;
  return {policy:'manual-postage-v1',tenant,id,offerId,listingId,buyerId,sellerId,itemCents,platformFeeCents,feePolicy,revision:1,stage:'destination',deadline:input.now+DAY,reservationExpiresAt:input.now+3*DAY};
}
export function setDestination(r:Reservation,a:Actor,revision:number,d:Destination,now:number){
  action(r,a,revision,'buyer',now,['destination','quote','tax','payment']);
  check(/^\d{5}$/.test(d.zip)&&/^[A-Z]{2}$/.test(d.state)&&!!d.city.trim()&&d.city.length<=80,'Enter ZIP, city and state');
  check(!d.allowSellerBeforePayment||(!!d.addressRef&&r.exactAddressRequested===true),'Explicit address permission requires a validated address');
  // AddressRef is an opaque validated address ID; raw address is stored in restricted separate storage.
  const destination={city:d.city.trim(),state:d.state,zip:d.zip,addressRef:d.addressRef,allowSellerBeforePayment:d.allowSellerBeforePayment===true};
  return advance(r,{destination,rate:undefined,tax:undefined,totalCents:undefined,stage:'quote',deadline:Math.min(now+DAY,r.reservationExpiresAt)});
}
export function requestExactAddress(r:Reservation,a:Actor,revision:number,now:number){
  action(r,a,revision,'seller',now,['quote']);
  // UI must explain: only when carrier requires exact delivery address to quote postage.
  if(r.exactAddressRequested)return r;
  return advance(r,{exactAddressRequested:true});
}
export function sellerQuote(r:Reservation,a:Actor,revision:number,q:ManualRate,now:number){
  action(r,a,revision,'seller',now,['quote','tax','payment']);
  check(!!r.destination&&(!r.exactAddressRequested||!!r.destination.addressRef&&r.destination.allowSellerBeforePayment===true)&&['USPS','UPS','FedEx'].includes(q.carrier)&&['carrier','Pirate Ship'].includes(q.source)&&
    q.tracked===true&&q.sellerAttested===true&&q.service.trim().length>0&&q.service.length<=80&&amount(q.cents)&&q.cents>0&&q.expiresAt>now,'Enter actual positive tracked seller quote');
  return advance(r,{rate:{...q,service:q.service.trim()},tax:undefined,totalCents:undefined,stage:'tax',deadline:Math.min(now+DAY,q.expiresAt,r.reservationExpiresAt)});
}
// Buyer supplies the full validated destination for tax only after a ZIP-based quote.
// Server address validator, not the client, supplies addressRef and normalized city/state/ZIP.
// Changed delivery region or prior full address always requires a fresh seller quote.
export function setTaxAddress(r:Reservation,a:Actor,revision:number,d:Destination,now:number){
  action(r,a,revision,'buyer',now,['tax']);
  check(!!r.destination&&!r.destination.addressRef&&!r.exactAddressRequested&&!!d.addressRef&&
    d.zip===r.destination?.zip&&d.city===r.destination?.city&&d.state===r.destination?.state&&!d.allowSellerBeforePayment,'Destination changed; request new quote');
  return advance(r,{destination:{...r.destination!,addressRef:d.addressRef,allowSellerBeforePayment:false}});
}
/** Trusted server tax calculation; this contract does not compute or verify tax itself. */
export function attachTax(r:Reservation,t:VerifiedTax,now:number){
  check(r.stage==='tax'&&r.deadline>now&&!!r.rate&&!!r.destination?.addressRef,'Full validated destination is required privately for tax');
  check(!!t.calculationId&&t.currency==='USD'&&t.revision===r.revision&&t.addressRef===r.destination?.addressRef&&t.itemCents===r.itemCents&&t.postageCents===r.rate?.cents&&t.expiresAt>now&&amount(t.cents),'Tax quote does not match');
  const totalCents=r.itemCents+r.rate!.cents+t.cents;check(amount(totalCents),'Invalid total');
  return advance(r,{tax:t,totalCents,stage:'payment',deadline:Math.min(now+DAY,r.rate!.expiresAt,t.expiresAt,r.reservationExpiresAt)});
}
/** Buyer explicitly confirms exact displayed total. Repeating confirmed request attaches same logical order.
 * Actual one-order creation and session creation require DB unique constraints + Stripe idempotency. */
export function confirmCheckout(r:Reservation,a:Actor,revision:number,total:number,orderId:string,now:number){
  check(role(r,a)==='buyer','Unavailable');
  if(r.stage==='checkout_pending'&&r.orderId===orderId&&r.totalCents===total&&revision===r.revision-1&&r.deadline>now)return r;
  action(r,a,revision,'buyer',now,['payment']);
  check(!!orderId&&!!r.rate&&r.rate.cents>0&&!!r.tax&&r.totalCents===total&&r.rate.expiresAt>now&&r.tax.expiresAt>now,'Review final amount');
  return advance(r,{orderId,stage:'checkout_pending'});
}
export function attachSession(r:Reservation,orderId:string,sessionId:string){
  check(r.stage==='checkout_pending'&&r.orderId===orderId&&!!sessionId,'Wrong checkout');
  if(r.sessionId){check(r.sessionId===sessionId,'Duplicate session');return r;}
  return {...r,sessionId};
}
/** ONLY after verified Stripe session expiry AND no payment. Never release on browser dismissal or uncertainty. */
export function releaseExpired(r:Reservation,now:number,provider:'none'|'expired_unpaid'|'unknown'){
  check(r.deadline<=now&&!['paid','shipped','delivered','completed','payout_recorded','refunded','disputed'].includes(r.stage),'Cannot expire');
  check(r.stage==='checkout_pending'?provider==='expired_unpaid':provider==='none','Payment reconciliation required');
  return advance(r,{stage:'expired'});
}
/** Verified provider event from trusted signature/balance/merchant adapter, never client request. */
export function applyPayment(r:Reservation,p:{orderId:string;sessionId:string;paymentId:string;currency:'USD';amountCents:number;revision:number}){
  check(r.orderId===p.orderId&&r.sessionId===p.sessionId&&!!p.paymentId&&p.currency==='USD'&&p.amountCents===r.totalCents,'Payment mismatch');
  if(r.paymentId){check(r.paymentId===p.paymentId,'Different payment');return r;}
  check(r.stage==='checkout_pending'&&p.revision===r.revision,'Payment requires reconciliation');
  return advance(r,{stage:'paid',paymentId:p.paymentId});
}
export function markShipped(r:Reservation,a:Actor,revision:number,tracking:{carrier:ManualRate['carrier'];number:string}){
  check(role(r,a)==='seller'&&r.stage==='paid'&&r.revision===revision&&tracking.carrier===r.rate?.carrier&&/^[A-Za-z0-9-]{6,60}$/.test(tracking.number),'Unavailable tracking');
  return advance(r,{stage:'shipped',tracking});
}
export function recordDelivery(r:Reservation){check(r.stage==='shipped','Not shipped');return advance(r,{stage:'delivered'});}
export function confirmReceipt(r:Reservation,a:Actor,revision:number){
  check(role(r,a)==='buyer'&&r.stage==='delivered'&&r.revision===revision,'Receipt unavailable');return advance(r,{stage:'completed'});
}
// Authorized settlement adapter must prove actual payment, delivery/receipt and no open dispute.
export function recordPayout(r:Reservation,reference:string){
  check(r.stage==='completed'&&!!r.paymentId&&!!reference,'Payout unavailable');
  return advance(r,{stage:'payout_recorded',payoutReference:reference});
}
export function recordPaymentException(r:Reservation,kind:'refunded'|'disputed'){
  check(!!r.paymentId&&['paid','shipped','delivered','completed','payout_recorded','disputed'].includes(r.stage),'No verified payment');
  return advance(r,{stage:kind});
}
/** Redacted role-specific projection: address ref only for the separately authorized address resolver.
 * Neither recipient metadata nor payment/session IDs are included; no public projection. */
export function view(r:Reservation,a:Actor,now:number){
  const who=role(r,a),d=r.destination;
  const sellerAddressAllowed=!!d?.addressRef&&(
    (['paid','shipped','delivered'].includes(r.stage)&&!!r.paymentId) ||
    (d.allowSellerBeforePayment&&r.exactAddressRequested&&r.deadline>now&&['quote','tax','payment','checkout_pending'].includes(r.stage))
  );
  return {stage:r.stage,revision:r.revision,deadline:r.deadline,exactAddressRequested:r.exactAddressRequested===true,itemCents:r.itemCents,postageCents:r.rate?.cents??null,
    taxCents:r.tax?.cents??null,totalCents:r.totalCents??null,rate:r.rate??null,
    destination:d?{zip:d.zip,city:d.city,state:d.state}:null,
    addressRef:who==='buyer'||sellerAddressAllowed?d?.addressRef??null:null,
    sellerPlatformFeeCents:who==='seller'?r.platformFeeCents:null,
    sellerItemProceedsCents:who==='seller'?r.itemCents-r.platformFeeCents:null,
    sellerProceeds:who==='seller'&&r.rate?r.itemCents-r.platformFeeCents+r.rate.cents:null,
    payAvailable:who==='buyer'&&r.stage==='payment'&&r.deadline>now,
    tracking:r.tracking??null,
    nextAction:r.stage==='destination'?'Share destination':r.stage==='quote'?'Seller supplies tracked postage':r.stage==='tax'?'Calculate applicable tax':r.stage==='payment'?'Confirm final total':r.stage==='checkout_pending'?'Check payment status':r.stage==='paid'?'Seller buys label and adds tracking':r.stage==='delivered'?'Buyer confirms receipt':null};
}
