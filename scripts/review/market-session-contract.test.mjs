// Offline contract only. No Stripe client, database, production route or approved jurisdictions.
// Never use request fields as evidence. The trusted service must resolve all records under lock.
// Preserve requireMarketUser, seller/guardian/KYC gates, manual reservation, signed Market webhook
// and immutable settlement journal. No training metadata, webhook dispatch or fee changes.
function planMarketSession(order, actor, evidence, now) {
  const stop = () => { throw Error('Recheck checkout eligibility'); };
  const valid = v => typeof v === 'string' && !!v.trim();
  const cents = n => Number.isSafeInteger(n) && n > 0 && n <= 99999999;
  if (!order || !actor || !evidence || !Number.isSafeInteger(now) || now <= 0) stop();
  const o = order, e = evidence;
  if (![o.id,o.buyer,o.seller,o.recipient,o.destinationRef,o.quoteId,o.jurisdiction,
        e.registrationRef,e.decisionRef,e.authorityRef].every(valid)) stop();
  if (o.tenant !== 'guild' || actor.tenant !== o.tenant || actor.id !== o.buyer ||
      o.buyer === o.seller || o.status !== 'pending_payment' || o.kind !== 'manual-v1-cash' ||
      o.eligible !== true || o.recipientVerified !== true || o.trackedQuote !== true ||
      !Number.isSafeInteger(o.revision) || o.revision < 1) stop();
  // Exact, versioned, non-transferable decision for item and postage.
  if (e.registrationStatus !== 'issued' || e.entity !== 'guild' ||
      e.decision !== 'verified-no-collection-duty' || e.taxCents !== 0 ||
      e.itemCovered !== true || e.shippingCovered !== true ||
      !Number.isSafeInteger(e.validFrom) || e.validFrom > now ||
      !['tenant','id','buyer','seller','recipient','destinationRef','jurisdiction','quoteId',
        'revision','itemCents','shippingCents'].every(key => e[key] === o[key])) stop();
  if (!cents(o.itemCents) || o.itemCents < 2500 || !cents(o.shippingCents)) stop();
  const fee = Math.floor((o.itemCents * 7 + 50) / 100);
  const total = o.itemCents + o.shippingCents + e.taxCents;
  if (!cents(total) || o.confirmedTotal !== total || o.confirmedDecision !== e.decisionRef ||
      o.feeCents !== fee || o.sellerCents !== total - fee) stop();
  // Fixed creation timestamp makes retries produce identical Checkout parameters.
  const times = [o.createdAt,o.quoteExpiry,o.reservationExpiry,e.validUntil,o.deadline];
  if (!times.every(Number.isSafeInteger) || o.createdAt > now || o.createdAt <= 0) stop();
  const expiry = Math.floor(Math.min(o.createdAt+35*60000,...times.slice(1))/1000);
  if (expiry < Math.ceil(now/1000)+1800) stop(); // only for new sessions; retrieve prior session first
  const metadata={manual_postage:'v1',order_id:o.id,offer_id:o.offerId,revision:String(o.revision)};
  if (!valid(o.offerId)) stop();
  const line=(name,unit_amount)=>({quantity:1,price_data:{currency:'usd',unit_amount,product_data:{name}}});
  return {params:{mode:'payment',payment_method_types:['card'],
    line_items:[line('Wrestling shoes',o.itemCents),line('Tracked postage',o.shippingCents)],
    expires_at:expiry,metadata,payment_intent_data:{metadata:{...metadata}}},
    idempotencyKey:'guild-manual-order-'+o.id,
    ledger:{decision:e.decisionRef,registration:e.registrationRef,quote:o.quoteId,
      destinationRef:o.destinationRef,revision:o.revision,order:o.id,recipient:o.recipient,
      item:o.itemCents,shipping:o.shippingCents,tax:e.taxCents,total,fee,seller:o.sellerCents}};
}

const now=1800000000000;
const actor={id:'buyer',tenant:'guild'};
const o={id:'order',offerId:'offer',tenant:'guild',buyer:'buyer',seller:'seller',recipient:'fixture',
 destinationRef:'address-version',quoteId:'tracked',jurisdiction:'synthetic',status:'pending_payment',
 kind:'manual-v1-cash',eligible:true,recipientVerified:true,trackedQuote:true,revision:2,
 itemCents:10000,shippingCents:845,feeCents:700,sellerCents:10145,confirmedTotal:10845,
 confirmedDecision:'test-only',createdAt:now,quoteExpiry:now+1980000,reservationExpiry:now+4000000,deadline:now+5000000};
const e={...o,registrationRef:'fixture',registrationStatus:'issued',entity:'guild',
 decisionRef:'test-only',authorityRef:'fixture',decision:'verified-no-collection-duty',
 taxCents:0,itemCovered:true,shippingCovered:true,validFrom:now,validUntil:now+6000000};
const result=planMarketSession(o,actor,e,now);
if(result.ledger.seller!==10145||result.ledger.fee!==700||result.ledger.total!==10845||
 result.params.expires_at!==(now+1980000)/1000||
 JSON.stringify(result)!==JSON.stringify(planMarketSession(o,actor,e,now+1000)))throw Error('totals/replay');
let blocked=0;
for(const [order,user,proof] of [
 ...[{registrationStatus:'pending'},{destinationRef:'changed'},{quoteId:'changed'},{validFrom:now+1},
 {validUntil:now},{revision:3},{decision:'unknown'},{taxCents:null},{taxCents:50},{authorityRef:''},
 {shippingCovered:false},{itemCovered:false},{jurisdiction:'other'}].map(p=>[o,actor,{...e,...p}]),
 ...[{confirmedTotal:10000},{feeCents:800},{recipientVerified:false},{eligible:false},{trackedQuote:false},
 {kind:'legacy'},{deadline:now+1000}].map(p=>[{...o,...p},actor,e]),
 [o,{...actor,id:'other'},e],[o,actor,null]]) {
 try{planMarketSession(order,user,proof,now)}catch{blocked++;continue}
 throw Error('unexpected approval');
}
if(blocked!==22)throw Error('count');
