import Stripe from 'stripe';

// Restricted first release. No environment variable or client field grants a jurisdiction.
export interface Clearance {
  decisionId:string; originCertificate:string; nexusReview:string; destinationReview:string;
  state:'DE'|'NH'|'OR'; effective:number; until:number; account:string;
  seller:string; recipient:string; processorCeilingCents:number;
  offer:string; addressRef:string; revision:number;
}
export const reservations:readonly {offer:string;seller:string;until:number}[]=Object.freeze([]);
export const reviewed:readonly Clearance[]=Object.freeze([]);
export type Deal={
  tenant:string; policy:string; feePolicy:string; offerId:string; buyerId:string; sellerId:string;
  stage:string; revision:number; deadline:number; reservationExpiresAt:number; orderId?:string; sessionId?:string;
  destination:{state:string;zip:string;city:string;addressRef:string};
  rate:{tracked:boolean;sellerAttested:boolean;cents:number;expiresAt:number;carrier:string};
  tax:{addressRef:string;calculationId:string;cents:number;itemCents:number;postageCents:number;expiresAt:number;currency:string;revision:number};
  platformFeeCents:number; itemCents:number;totalCents:number;
};
export function check(valid:unknown):asserts valid {if(!valid)throw Error('Checkout unavailable')}
const cents=(x:number)=>Number.isSafeInteger(x)&&x>=0&&x<=99999999;
export function quote(r:Deal,proof:Clearance,now:number){
  const {destination:d,tax:t,rate:q,itemCents:item}=r;
  const revision=r.stage==='payment'?r.revision:r.revision-1;
  check(r.tenant==='guild'&&r.policy==='manual-postage-v1'&&r.feePolicy==='guild-sale-flat7-v1'&&
    ['payment','checkout_pending'].includes(r.stage)&&r.buyerId!==r.sellerId&&revision===proof.revision);
  check(['DE','NH','OR'].includes(proof.state)&&proof.state===d.state&&/^\d{5}$/.test(d.zip)&&d.city.trim()&&
    proof.seller===r.sellerId&&proof.offer===r.offerId&&proof.addressRef===d.addressRef&&t.addressRef===d.addressRef&&
    /^taxcalc_[a-zA-Z0-9]+$/.test(t.calculationId)&&t.revision===revision-1);
  check([proof.decisionId,proof.originCertificate,proof.nexusReview,proof.destinationReview,d.addressRef].every(x=>typeof x==='string'&&x.trim().length>0));
  check(Number.isSafeInteger(proof.effective)&&proof.effective<=now&&/^acct_[a-zA-Z0-9]+$/.test(proof.recipient)&&proof.recipient!==proof.account);
  const end=[r.deadline,r.reservationExpiresAt,q.expiresAt,t.expiresAt,proof.until];
  check(end.every(Number.isSafeInteger)&&proof.until>=Math.min(...end.slice(0,4)));
  const expires=Math.floor(Math.min(...end)/1000);
  check(expires>Math.ceil(now/1000)+(r.sessionId?0:1800)&&expires<=Math.floor(now/1000)+86400);
  check(cents(item)&&item>=2500&&q.tracked===true&&q.sellerAttested===true&&['USPS','UPS','FedEx'].includes(q.carrier)&&cents(q.cents)&&q.cents>0);
  const fee=Math.floor((item*7+50)/100);
  check(cents(proof.processorCeilingCents)&&proof.processorCeilingCents>0&&fee>proof.processorCeilingCents&&r.platformFeeCents===fee);
  check(t.itemCents===item&&t.postageCents===q.cents&&t.cents===0&&t.currency==='USD'&&cents(r.totalCents)&&r.totalCents===item+q.cents);
  return {fee,seller:item-fee+q.cents,total:r.totalCents,expires,revision};
}
export function verifyCalculation(r:Deal,c:Stripe.Tax.Calculation,expires:number){
  const a=c.customer_details?.address,line=c.line_items?.data[0],shipping=c.shipping_cost;
  check(c.livemode===true&&c.id===r.tax.calculationId&&c.currency==='usd'&&(c.expires_at??0)>=expires&&
    c.customer_details.address_source==='shipping'&&a?.country==='US'&&a.state===r.destination.state&&a.postal_code===r.destination.zip&&
    a.city?.toLowerCase()===r.destination.city.toLowerCase()&&a.line1?.trim());
  check(c.line_items?.has_more===false&&c.line_items.data.length===1&&line?.livemode===true&&line.quantity===1&&
    line.reference===r.offerId&&line.amount===r.itemCents&&line.tax_code==='txcd_30021000'&&line.amount_tax===0&&line.tax_behavior==='exclusive'&&
    shipping?.amount===r.rate.cents&&shipping.tax_code==='txcd_92010001'&&shipping.amount_tax===0&&shipping.tax_behavior==='exclusive');
  check(c.amount_total===r.totalCents&&c.tax_amount_exclusive===0&&c.tax_amount_inclusive===0&&
    c.tax_breakdown.length>0&&c.tax_breakdown.every(b=>b.amount===0&&b.inclusive===false&&b.taxability_reason==='not_subject_to_tax'&&
      b.tax_rate_details?.country==='US'&&b.tax_rate_details.state===a.state));
}
export function sessionRequest(r:Deal,p:Clearance,now:number):Stripe.Checkout.SessionCreateParams{
  const {expires}=quote(r,p,now);
  check(r.stage==='checkout_pending'&&r.orderId);
  const url='https://www.wrestlingguild.com/market/manual-postage/'+encodeURIComponent(r.offerId);
  const metadata={manual_postage:'guild-live-v1',order_id:r.orderId,offer_id:r.offerId,revision:String(r.revision)};
  const line=(name:string,unit_amount:number)=>({quantity:1,price_data:{currency:'usd',unit_amount,product_data:{name}}});
  return {mode:'payment',payment_method_types:['card'],automatic_tax:{enabled:false},expires_at:expires,
    line_items:[line('Wrestling shoes',r.itemCents),line('Tracked shipping',r.rate.cents)],
    success_url:url,cancel_url:url,metadata,payment_intent_data:{metadata}};
}
export function verifySession(s:Stripe.Checkout.Session,id:string,offer:string,total:number){
  check(s.livemode===true&&/^cs_live_[A-Za-z0-9]+$/.test(s.id)&&s.mode==='payment'&&s.currency==='usd'&&
    s.metadata?.manual_postage==='guild-live-v1'&&s.metadata.order_id===id&&s.metadata.offer_id===offer&&s.amount_total===total);
}
export function signed(stripe:Stripe,raw:string,signature:string,secret:string){
  const e=stripe.webhooks.constructEvent(raw,signature,secret,300);
  check(e.livemode===true&&!e.account&&!('context' in e&&e.context)&&/^evt_[a-zA-Z0-9]+$/.test(e.id));
  return e;
}
export function settlement(order:{item_cents:number;postage_cents:number;fee_cents:number;tax_cents:number;total_cents:number;seller_proceeds_cents:number},
  charge:Stripe.Charge,payment:string){
  const balance=charge.balance_transaction;
  check(charge.livemode===true&&charge.captured&&charge.paid&&charge.payment_intent===payment&&charge.currency==='usd'&&
    charge.amount===order.total_cents&&charge.amount_captured===charge.amount&&balance&&typeof balance!=='string'&&balance.source===charge.id&&
    balance.currency==='usd'&&balance.amount===charge.amount&&balance.net===charge.amount-balance.fee&&cents(balance.fee));
  check(cents(order.item_cents)&&order.item_cents>=2500&&cents(order.postage_cents)&&order.postage_cents>0&&order.tax_cents===0&&
    order.total_cents===order.item_cents+order.postage_cents&&order.fee_cents===Math.floor((order.item_cents*7+50)/100)&&
    order.seller_proceeds_cents===order.total_cents-order.fee_cents);
  return {seller:order.seller_proceeds_cents,processor:balance.fee,contribution:order.fee_cents-balance.fee};
}
