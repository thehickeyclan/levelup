import {NextRequest,NextResponse} from 'next/server';
import {requireMarketUser} from '@/lib/market/auth';
import {resolvePayoutRecipientId} from '@/lib/market/seller';
import {bind,runtime as provider} from '@/lib/market/manual/runtime';
import {openAddress} from '@/lib/market/manual/manual-address';
import {attachTax,type Reservation} from '@/lib/market/manual/manual-postage';
import {check,reviewed,quote,verifyCalculation,verifySession,sessionRequest,type Deal} from '@/lib/market/manual/adapter';

const reply=(data:object,status=200)=>NextResponse.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
type Context={params:Promise<{id:string}>};
export async function pay(req:NextRequest,ctx:Context,body:Record<string,unknown>){
  try{
    const auth=await requireMarketUser();
    if(auth.error)return auth.error;
    const {id}=await ctx.params;
    check(auth.tenant.slug==='guild'&&auth.user?.id&&/^[a-f0-9-]{36}$/i.test(id));
    const proof=reviewed.find(x=>x.offer===id);
    if(!proof||process.env.GUILD_MANUAL_LIVE_ADMISSION!=='approved')return reply({error:'Checkout is not available for this offer.'},409);
    const {stripe,account}=provider();
    check(proof.account===account);
    const db=await bind(stripe,account);
    const buyer=auth.user.id;
    const {data,error}=await db.from('market_manual_postage_deals').select('state,address_ciphertext').eq('tenant_slug','guild')
      .eq('offer_id',id).eq('buyer_id',buyer).eq('seller_id',proof.seller).single();
    const r=data?.state as Deal;
    check(!error&&r?.offerId===id&&r.buyerId===buyer&&r.sellerId===proof.seller);
    const start=r.stage==='tax';
    const now=Date.now();
    const taxRevision=start?r.revision:r.tax.revision;
    const actor={tenant:'guild',id:buyer,eligible:true};
    const address=openAddress(r as Reservation,actor,data.address_ciphertext,process.env.GUILD_MANUAL_ADDRESS_KEY,now);
    check(address.state===proof.state&&address.zip===r.destination.zip&&address.city.toLowerCase()===r.destination.city.toLowerCase()&&address.state===r.destination.state&&proof.addressRef===r.destination.addressRef&&proof.revision===taxRevision+1);
    check(start?body.action==='tax'&&body.revision===r.revision:body.action==='checkout'&&body.confirmed===true&&body.totalCents===r.totalCents&&body.revision===proof.revision);
    const [a,b,recipient]=await Promise.all([resolvePayoutRecipientId(db,buyer),resolvePayoutRecipientId(db,r.sellerId),stripe.accounts.retrieve(proof.recipient)]);
    check(a===buyer&&b===r.sellerId&&recipient.id===proof.recipient&&recipient.metadata?.guild_seller_id===r.sellerId&&recipient.payouts_enabled&&recipient.capabilities?.transfers==='active');
    const basis={addressRef:proof.addressRef,revision:taxRevision,itemCents:r.itemCents,postageCents:r.rate.cents,currency:'USD' as const};
    if(!start)quote(r,proof,now);
    check(proof.effective<=now&&proof.until>now&&proof.originCertificate.trim()&&proof.nexusReview.trim()&&proof.destinationReview.trim()&&['DE','NH','OR'].includes(address.state));
    const calc=await stripe.tax.calculations.create({currency:'usd',expand:['line_items'],
      line_items:[{quantity:1,reference:id,amount:r.itemCents,tax_behavior:'exclusive',tax_code:'txcd_30021000'}],
      shipping_cost:{amount:r.rate.cents,tax_behavior:'exclusive',tax_code:'txcd_92010001'},
      customer_details:{address_source:'shipping',address:{country:'US',state:address.state,city:address.city,line1:address.line1,line2:address.line2,postal_code:address.zip}}
    },{idempotencyKey:'guild-live-tax-'+id+'-'+taxRevision});
    check(calc.id&&calc.expires_at&&calc.customer_details.address?.line1===address.line1&&(calc.customer_details.address.line2??'')===address.line2);
    const priced=start?attachTax(r as Reservation,{...basis,calculationId:calc.id,cents:calc.tax_amount_exclusive,expiresAt:calc.expires_at*1000},now) as Deal:r;
    const summary=quote(priced,proof,now);
    verifyCalculation(priced,calc,summary.expires);
    if(start){
      const saved=await db.rpc('market_manual_advance',{p_tenant:'guild',p_offer:id,p_actor:buyer,p_expected:r.revision,p_next:priced,p_address:null});
      check(!saved.error&&saved.data?.revision===summary.revision);
      return reply({itemCents:r.itemCents,shippingCents:r.rate.cents,taxCents:priced.tax.cents,totalCents:summary.total,revision:summary.revision,expiresAt:summary.expires*1000});
    }
    const prepared=await db.rpc('market_manual_prepare_payment',{p_tenant:'guild',p_offer:id,p_buyer:buyer,p_revision:summary.revision,p_total:summary.total});
    const next=prepared.data as Deal;
    check(!prepared.error&&next?.offerId===id&&next.buyerId===buyer&&next.orderId);
    const params=next.sessionId?null:sessionRequest(next,proof,Date.now());
    check(next.totalCents===summary.total&&(!params||params.expires_at===summary.expires));
    const pin=await db.rpc('guild_live_pin',{p_order:next.orderId,p_seller:proof.seller,p_recipient:proof.recipient,p_platform:account,p_decision:proof.decisionId,p_ceiling:proof.processorCeilingCents});
    check(!pin.error&&pin.data===true);
    const s=next.sessionId?await stripe.checkout.sessions.retrieve(next.sessionId):
      await stripe.checkout.sessions.create(params!,{idempotencyKey:'guild-live-order-'+next.orderId});
    verifySession(s,next.orderId,id,summary.total);
    check(s.expires_at===summary.expires&&s.metadata?.revision===String(next.revision)&&s.status==='open'&&s.url&&new URL(s.url).origin==='https://checkout.stripe.com');
    const attached=await db.rpc('market_manual_attach_live_session',{p_tenant:'guild',p_offer:id,p_order:next.orderId,p_session:s.id});
    check(!attached.error&&attached.data?.sessionId===s.id);
    return reply({checkoutUrl:s.url});
  }catch{return reply({error:'Checkout unavailable. Refresh your offer to check its status.'},409)}
}
