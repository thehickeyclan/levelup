'use client';
import {useEffect,useState} from 'react';
import Link from 'next/link';
import {dollars} from '@/apps/mobile/lib/market-stories';
import {manualTaxDisclosure,exactManualTotal,manualPreReservationNotice,buyerTaxEstimateCents,type BuyerTaxEstimate} from '@/apps/mobile/lib/manual-deal-summary';
type Deal={paymentAvailable:boolean;tracking?:{carrier:string;number:string};exactAddressRequested:boolean;addressAvailable:boolean;stage:string;revision:number;deadline:number;itemCents:number;postageCents:number|null;taxCents:number|null;totalCents:number|null;sellerProceeds:number|null;sellerPlatformFeeCents:number|null;sellerItemProceedsCents:number|null;destination:{zip:string;city:string;state:string}|null};
type Summary={title:string;role:'buyer'|'seller';itemCents?:number;offerStatus:string;deal:Deal|null};
export function ManualDeal({id}:{id:string}){
 const [data,setData]=useState<Summary|null>(null),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [estimate,setEstimate]=useState<BuyerTaxEstimate|null>(null);
 const [zip,setZip]=useState(''),[city,setCity]=useState(''),[state,setState]=useState(''),[carrier,setCarrier]=useState('USPS'),[source,setSource]=useState('carrier'),[service,setService]=useState(''),[price,setPrice]=useState(''),[attested,setAttested]=useState(false);
 const [line1,setLine1]=useState(''),[line2,setLine2]=useState(''),[consent,setConsent]=useState(false),[tracking,setTracking]=useState(''),[privateAddress,setPrivateAddress]=useState<{line1:string;line2:string;city:string;state:string;zip:string}|null>(null);
 const path='/api/market/manual-postage/'+encodeURIComponent(id);
 useEffect(()=>{fetch(path,{cache:'no-store'}).then(async r=>{const j=await r.json();if(!r.ok)throw Error(j.error);setData(j);}).catch(()=>setError('Unable to open this private deal.'));},[path]);
 useEffect(()=>{
   if(data?.deal?.stage!=='checkout_pending')return;
   let active=true,attempts=0;
   const timer=setInterval(async()=>{
     if(++attempts>=12)clearInterval(timer);
     try{
       const res=await fetch(path,{cache:'no-store'});
       if(!res.ok)return;
       const next=await res.json();
       if(active&&next.deal?.stage!=='checkout_pending')setData(next);
     }catch{/* Manual refresh stays available. */}
   },5000);
   return ()=>{active=false;clearInterval(timer)};
 },[data?.deal?.stage,path]);
 async function send(action:string,values:Record<string,unknown>={}){
  if(busy)return;setBusy(true);setError('');
  try{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,revision:action==='checkout'&&data?.deal?.stage==='checkout_pending'?data.deal.revision-1:data?.deal?.revision,...values})});const j=await r.json();if(!r.ok)throw Error(j.error);if(j.estimate){setEstimate(j.estimate);return;}setEstimate(null);if(j.checkoutUrl&&typeof j.checkoutUrl==='string'&&j.checkoutUrl.startsWith('https://checkout.stripe.com/')){window.location.assign(j.checkoutUrl);return;}setData(j);return true;}catch(e){setError(e instanceof Error?e.message:'Try again.');}finally{setBusy(false);}
 }
 const d=data?.deal;const role=data?.role;const tax=manualTaxDisclosure(d?.taxCents??null);const finalTotal=d?exactManualTotal(d):null;const estimated=role==='buyer'?buyerTaxEstimateCents(estimate,d?.revision,Date.now()):null;
 const exact=Boolean(d?.stage==='quote'&&d.exactAddressRequested);
 const canAddAddress=Boolean(role==='buyer'&&d?.destination&&!d.addressAvailable&&(exact||d.stage==='tax'));
 async function revealAddress(){setPrivateAddress(null);setError('');try{const r=await fetch(path+'?address=true',{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);setPrivateAddress(j.address);}catch{setError('Private address unavailable.');}}

 return <main className="mx-auto max-w-lg space-y-4 p-4 pb-24"><Link href="/market/offers" className="text-accent">← Offers</Link>
 <button type="button" disabled={busy} className="rounded-lg border px-3 py-2" onClick={()=>window.location.reload()}>Refresh order status</button>
 <h1 className="text-2xl font-bold">{data?.title??'Shipping details'}</h1>
 {error&&<p role="alert" className="text-red-600">{error}</p>}
 {data&&<section className="space-y-3 rounded-2xl border border-border bg-card p-4"><h2 className="font-bold">{!d?'Cash offer':d.stage==='destination'?'Waiting for destination':d.stage==='quote'?'Waiting for postage quote':d.stage==='tax'?'Waiting for tax confirmation':d.stage}</h2><p className="text-xl">Item price: {dollars(d?.itemCents??data.itemCents??0)}</p><p>Buyer pays postage separately. No payment until the final total is confirmed.</p>
 {d&&<p>Respond by {new Date(d.deadline).toLocaleString('en-US',{timeZone:'America/New_York',timeZoneName:'short'})}</p>}
 {d?.destination&&<p>Destination: {d.destination.city}, {d.destination.state} {d.destination.zip}</p>}
 {d&&<p>Buyer-paid tracked postage: {d.postageCents==null?'Awaiting seller quote':dollars(d.postageCents)}</p>}
 {d?.sellerPlatformFeeCents!=null&&<p>Platform fee (item only): −{dollars(d.sellerPlatformFeeCents)}</p>}
 {d?.sellerItemProceedsCents!=null&&<p>Item proceeds: {dollars(d.sellerItemProceedsCents)}</p>}
 {d?.sellerProceeds!=null&&<p>Item proceeds plus postage reimbursement (before label purchase): {dollars(d.sellerProceeds)}</p>}
 {d?.stage==='quote'&&role==='seller'&&!d.exactAddressRequested&&<button className="w-full rounded-xl border p-3" disabled={busy} onClick={()=>void send('request-exact-address')}>Request exact address only if carrier requires it</button>}
 {d?.addressAvailable&&<div><button className="rounded-xl border p-3" onClick={()=>privateAddress?setPrivateAddress(null):void revealAddress()}>{privateAddress?'Hide private address':'Show private address'}</button>{privateAddress&&<p className="mt-2">{privateAddress.line1} {privateAddress.line2}<br/>{privateAddress.city}, {privateAddress.state} {privateAddress.zip}</p>}</div>}
 {canAddAddress&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();if(!d?.destination)return;void send('address',{address:{...d.destination,line1,line2,country:'US'},consent,shareWithSeller:exact}).then(ok=>{if(!ok)return;setLine1('');setLine2('');setConsent(false);});}}>
 <p>{exact?'The seller requests the exact shipping address to obtain tracked postage. This is private to the seller and you.':'Enter your delivery address privately for applicable tax. The seller does not see the street address before payment.'}</p>
 <label className="block">Street address<input required autoComplete="address-line1" className="block w-full rounded border bg-background p-3" value={line1} onChange={e=>setLine1(e.target.value)}/></label>
 <label className="block">Apartment or unit (optional)<input autoComplete="address-line2" className="block w-full rounded border bg-background p-3" value={line2} onChange={e=>setLine2(e.target.value)}/></label>
 <label className="flex gap-2"><input required type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)}/>I agree to this use of my delivery address.</label>
 <button className="w-full rounded-xl bg-accent p-3 font-bold text-black" disabled={busy||!consent}>Save private address</button></form>}
 {d?.stage==='tax'&&(!d.paymentAvailable?<p role="status">Tax and payment are unavailable. No funds are due.</p>:role==='buyer'&&d.addressAvailable?<button disabled={busy} className="w-full rounded-xl bg-accent p-3 font-bold text-black" onClick={()=>void send('tax')}>Calculate applicable tax</button>:null)}
 {role==='buyer'&&(d?<p>{tax.label}: {tax.cents===null?(estimated===null?'Pending':dollars(estimated)):dollars(tax.cents)} {tax.notice}</p>:<p>{manualPreReservationNotice(role)}</p>)}
 {role==='seller'&&!d&&<p>{manualPreReservationNotice(role)}</p>}
 {role==='buyer'&&finalTotal!=null&&<p className="text-xl font-bold">Final total: {dollars(finalTotal)}</p>}
 {role==='buyer'&&d?.paymentAvailable&&['payment','checkout_pending'].includes(d.stage)&&d.deadline>Date.now()&&finalTotal!=null&&<button disabled={busy} className="w-full rounded-xl bg-accent p-3 font-bold text-black" onClick={()=>void send('checkout',{confirmed:true,totalCents:finalTotal})}>{d.stage==='payment'?'Confirm and pay '+dollars(finalTotal)+'':'Resume checkout'}</button>}
 {d?.stage==='checkout_pending'&&<p>Waiting for verified payment. Do not ship.</p>}
 {role==='seller'&&d?.stage==='paid'&&d.paymentAvailable&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void send('ship',{tracking});}}><label>Tracking number<input required className="block w-full rounded border bg-background p-3" value={tracking} onChange={e=>setTracking(e.target.value)}/></label><button className="w-full rounded-xl bg-accent p-3 font-bold text-black" disabled={busy}>Confirm shipment</button></form>}
 {d?.tracking&&<p>Tracking: {d.tracking.carrier} · {d.tracking.number}</p>}
 {role==='buyer'&&d?.stage==='shipped'&&d.paymentAvailable&&<button disabled={busy} className="w-full rounded-xl border p-3" onClick={()=>void send('receipt')}>Confirm I received my shoes</button>}
 {d?.stage==='completed'&&<p>Receipt confirmed. Payout is not recorded until verified separately.</p>}
 {!d&&role==='seller'&&data.offerStatus==='pending'&&<button className="w-full rounded-xl bg-accent p-3 font-bold text-black" disabled={busy} onClick={()=>void send('reserve')}>Reserve and request destination</button>}
 {!d&&role==='buyer'&&<p>Waiting for seller to respond.</p>}
 {d?.stage==='destination'&&role==='buyer'&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void send('destination',{zip,city,state:state.toUpperCase()});}}><p>Only ZIP, city and state are shared with the seller for quoting. Do not enter a street address.</p><label className="block">ZIP<input className="block w-full rounded border bg-background p-3" required inputMode="numeric" maxLength={5} value={zip} onChange={e=>setZip(e.target.value)}/></label><label className="block">City<input className="block w-full rounded border bg-background p-3" required value={city} onChange={e=>setCity(e.target.value)}/></label><label className="block">State<input className="block w-full rounded border bg-background p-3" required maxLength={2} value={state} onChange={e=>setState(e.target.value)}/></label><button className="w-full rounded-xl bg-accent p-3 font-bold text-black" disabled={busy}>Share destination</button></form>}
 {d?.stage==='quote'&&role==='seller'&&<form className="space-y-3" onSubmit={e=>{e.preventDefault();void send('quote',{carrier,source,service,cents:Math.round(Number(price)*100),attested});}}><label className="block">Carrier<select className="block w-full rounded border bg-background p-3" value={carrier} onChange={e=>setCarrier(e.target.value)}>{['USPS','UPS','FedEx'].map(c=><option key={c}>{c}</option>)}</select></label><label className="block">Quote from<select className="block w-full rounded border bg-background p-3" value={source} onChange={e=>setSource(e.target.value)}><option value="carrier">Carrier</option><option>Pirate Ship</option></select></label><label className="block">Tracked service<input className="block w-full rounded border bg-background p-3" required value={service} onChange={e=>setService(e.target.value)}/></label><label className="block">Postage ($)<input className="block w-full rounded border bg-background p-3" required inputMode="decimal" value={price} onChange={e=>setPrice(e.target.value)}/></label><label className="flex gap-2"><input type="checkbox" required checked={attested} onChange={e=>setAttested(e.target.checked)}/>This is an actual tracked shipping quote for this destination.</label><button className="w-full rounded-xl bg-accent p-3 font-bold text-black" disabled={busy||!attested}>Submit quote</button></form>}
 </section>}</main>;
}
