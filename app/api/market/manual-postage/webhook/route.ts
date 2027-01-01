import {NextRequest,NextResponse} from 'next/server';
import {bind,runtime as provider} from '@/lib/market/manual/runtime';
import {check,settlement,signed,verifySession} from '@/lib/market/manual/adapter';

const reply=(status:number)=>NextResponse.json({received:status===200},{status,headers:{'Cache-Control':'no-store'}});
// The reconciliation route must remain available when checkout admission is closed.
export async function POST(req:NextRequest){
  try{
    const {stripe,account,secret}=provider();
    const event=signed(stripe,await req.text(),req.headers.get('stripe-signature')||'',secret);
    let sessionId:string|undefined,payment:string|undefined,kind:string;
    const obj=event.data.object;check('id' in obj);
    if(event.type==='checkout.session.completed'||event.type==='checkout.session.expired'){
      const item=event.data.object;
      if(item.metadata?.manual_postage!=='guild-live-v1')return reply(200);
      sessionId=item.id;kind=event.type==='checkout.session.completed'?'paid':'expired';
    }else if(event.type==='charge.refunded'||event.type==='charge.dispute.created'){
      const item=event.data.object;
      if(item.object==='charge'&&item.metadata?.manual_postage!=='guild-live-v1')return reply(200);
      check(typeof item.payment_intent==='string');
      payment=item.payment_intent;kind=item.object==='charge'?'refunded':'disputed';
    }else return reply(200);
    const db=await bind(stripe,account,true);
    if(kind==='disputed'){
      const dispute=await stripe.disputes.retrieve(obj.id);
      check(dispute.livemode&&dispute.payment_intent===payment&&dispute.currency==='usd'&&dispute.amount>0);
      const pi=await stripe.paymentIntents.retrieve(payment!);
      if(pi.metadata.manual_postage!=='guild-live-v1')return reply(200);
    }
    const query=db.from('market_manual_payment_orders').select('*').eq('tenant_slug','guild');
    const {data:o,error}=await (sessionId&&'metadata' in obj?query.eq('id',obj.metadata?.order_id):query.eq('payment_id',payment!)).single();
    check(!error&&o&&o.tax_cents===0);
    const s=await stripe.checkout.sessions.retrieve(sessionId??o.session_id);
    verifySession(s,o.id,o.offer_id,o.total_cents);
    check(s.metadata?.revision===String(o.confirmed_revision+1)&&(!sessionId||s.id===sessionId));
    if(!o.session_id&&sessionId){
      const recovered=await db.rpc('market_manual_attach_live_session',{p_tenant:'guild',p_offer:o.offer_id,p_order:o.id,p_session:s.id});
      check(!recovered.error&&recovered.data?.sessionId===s.id);
    }else check(s.id===o.session_id);
    let taxRef:string|null=null;
    if(kind==='expired'){
      check(s.status==='expired'&&s.payment_status==='unpaid'&&!s.payment_intent&&!o.payment_id);
    }else{
      check(s.status==='complete'&&s.payment_status==='paid'&&typeof s.payment_intent==='string'&&(!payment||payment===s.payment_intent));
      payment=s.payment_intent;
      check(!o.payment_id||o.payment_id===payment);
      const pi=await stripe.paymentIntents.retrieve(payment);
      check(pi.livemode&&pi.status==='succeeded'&&pi.metadata.order_id===o.id&&pi.metadata.offer_id===o.offer_id&&pi.amount_received===o.total_cents&&pi.currency==='usd'&&typeof pi.latest_charge==='string');
      const ch=await stripe.charges.retrieve(pi.latest_charge,{expand:['balance_transaction']});
      const ledger=settlement(o,ch,payment);
      const recorded=await db.rpc('guild_live_receipt',{p_order:o.id,p_platform:account,p_charge:ch.id,p_processor:ledger.processor});
      check(!recorded.error&&recorded.data===true);
      if(ch.disputed||kind==='disputed'||ch.amount_refunded>0){
        const held=await db.rpc('guild_live_hold',{p_order:o.id,p_charge:ch.id});
        check(!held.error&&held.data===true);
      }
      if(kind==='paid'){
        if(o.payment_id&&o.tax_transaction_id)return reply(200);
        const reference='guild-live-'+o.id;
        const tax=await stripe.tax.transactions.createFromCalculation({calculation:o.tax_calculation_id,reference},{idempotencyKey:reference});
        check(tax.livemode&&tax.type==='transaction'&&tax.reference===reference&&tax.currency==='usd');
        taxRef=tax.id;
      }else if(kind==='refunded'){
        check(ch.id===obj.id&&ch.refunded===true&&ch.amount_refunded===o.total_cents&&o.tax_transaction_id);
        if(o.status==='refunded'&&o.tax_reversal_id)return reply(200);
        const reference='guild-live-reverse-'+o.id;
        const reverse=await stripe.tax.transactions.createReversal({mode:'full',original_transaction:o.tax_transaction_id,reference},{idempotencyKey:reference});
        check(reverse.livemode&&reverse.type==='reversal'&&reverse.reference===reference&&reverse.currency==='usd'&&reverse.reversal?.original_transaction===o.tax_transaction_id);
        taxRef=reverse.id;
      }
    }
    const result=await db.rpc('market_manual_live_event',{p_tenant:'guild',p_offer:o.offer_id,p_order:o.id,p_event:event.id,p_kind:kind,p_session:s.id,p_payment:payment??null,p_total:o.total_cents,p_tax_ref:taxRef});
    return reply(result.error?503:200);
  }catch{return reply(503)}
}
