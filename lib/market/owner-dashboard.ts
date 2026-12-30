import { fromZonedTime, toZonedTime } from 'date-fns-tz';

export const periods = ['day','week','month'] as const;
export type Period = typeof periods[number];
export type Window = {start:string; end:string; previousStart:string; previousEnd:string; label:string; previousLabel:string};
export function periodOf(value: unknown): Period {
  return periods.includes(value as Period) ? value as Period : 'day';
}
const zone = 'America/New_York';
/** Calendar-to-date Eastern, Monday week. Previous period uses elapsed time capped at its end. */
export function windows(now: Date, period: Period): Window {
  const z = toZonedTime(now, zone);
  const start = new Date(z.getFullYear(),z.getMonth(),z.getDate());
  if (period==='week') start.setDate(start.getDate()-(start.getDay()+6)%7);
  if (period==='month') start.setDate(1);
  const last = new Date(start);
  if(period==='month') last.setMonth(last.getMonth()-1);
  else last.setDate(last.getDate()-(period==='week'?7:1));
  const a=fromZonedTime(start,zone), b=fromZonedTime(last,zone);
  const previousEnd = new Date(Math.min(a.getTime(),b.getTime()+Math.max(0,now.getTime()-a.getTime())));
  const fmt=(d:Date)=>new Intl.DateTimeFormat('en-US',{timeZone:zone,month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'}).format(d);
  return {start:a.toISOString(),end:now.toISOString(),previousStart:b.toISOString(),previousEnd:previousEnd.toISOString(),label:fmt(a)+' – '+fmt(now)+' ET',previousLabel:fmt(b)+' – '+fmt(previousEnd)+' ET'};
}
export function ownerAllowed(tenant:string,userId:string|null,role:string|null,configuredId:string|undefined) {
  return tenant==='guild' && !!userId && role==='admin' && !!configuredId &&
    /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(configuredId) && userId===configuredId.toLowerCase();
}
export type Metrics = Record<string,number|null>;
export type Shoe = {name:string; size?:string; value:number; segment?:string; photo?:string; cash?:number; trade?:number; both?:number};
export const trendKeys=['fees','gmv','orders','offers','messages'] as const;
export type TrendKey=typeof trendKeys[number];
export type TrendBucket={index:number;start:string;end:string}&Record<TrendKey,number|null>;
export type Trend={current:TrendBucket[];previous:TrendBucket[]};
export type PublicListing={id:string;title:string;size?:string;photo?:string};
export type TrafficCounts={visitors:number;pageviews:number};
export type TrafficPeriod={label:string;site:TrafficCounts|null;market:TrafficCounts|null;detail:TrafficCounts|null;issues:string[]};
export type Traffic={current:TrafficPeriod;prior:TrafficPeriod;rows:(PublicListing&{current:TrafficCounts|null;prior:TrafficCounts|null})[]|null;partial:boolean};
export type Report = {
  publicListings?:PublicListing[]|null;
  current:Metrics; previous:Metrics; inventory:Metrics;
  topViewed:Shoe[]|null; topFollowed:Shoe[]|null; supply:Shoe[]|null; demand:Shoe[]|null; topOffers?:Shoe[]|null; trend?:Trend;
  attention:Metrics; founderConfigured:boolean;
};
export const groups = [
  {title:'Marketplace activity',items:[
    ['buyers','Active buyers','Distinct accounts making an offer or creating an order'],['sellers','Active sellers','Distinct accounts receiving an offer, order or creating an active listing'],['newBuyers','New buyers','First-ever buyer activity; not reliably tracked'],['newSellers','New sellers','First-ever seller activity; not reliably tracked'],['newListings','New active listings','Currently active listings created in this period'],['newFollows','New saved pairs','Public listing follow relationships created in period; excludes removed follows'],['followers','Unique new followers','Distinct accounts with a surviving public-listing follow created in period'],['views','Listing views','Lifetime counters only; period history unavailable']
  ]},
  {title:'Offers & negotiations',items:[
    ['offers','Offers sent','Offers created in period'],['cash','Cash','Cash offers'],['trade','Trade','Trade offers'],['both','Trade + cash','Cash-and-trade offers'],['accepted','Accepted','Current status of offers created in period'],['open','Open','Pending and not expired as of report'],['expired','Expired','Expired status or pending past expiry'],['declined','Declined','Current declined status'],['countered','Countered','Current countered status'],['conversion','Acceptance rate','Accepted ÷ created offer records; not payment conversion'],['offerPaid','Offers linked to paid cash order','Accepted offers with currently paid or completed linked order'],['offerCompleted','Offers linked to completed cash order','Accepted offers with completed linked cash order'],['founderOffers','Offers on Matt’s listings','Verified founder seller IDs only'],['communityOffers','Offers on community listings','Non-founder listing sellers, if configured']
  ]},
  {title:'Money & orders',items:[
    ['orders','Orders created','Cash orders created in period; includes cash-and-trade orders'],['paid','Paid / in progress','Current paid, shipped or delivered orders in created cohort'],['complete','Completed orders','Current completed orders in created cohort'],['pending','Awaiting payment','Current pending-payment orders in cohort'],['refunded','Refunded','Current refunded orders in cohort'],['disputed','Disputed','Current disputed orders in cohort'],['gmv','Paid + completed GMV','Item value only, excludes shipping/tax; not revenue'],['fees','Recorded sale fees','Recorded fees on paid/completed orders; not net revenue'],['contribution','Net contribution','Actual processing, payouts, refunds and costs not reconciled'],['tradesCompleted','Completed trades','Both receipts verified; created cohort, not additive with cash orders']
  ]},
  {title:'Conversations',items:[
    ['messages','Messages','Market-thread messages created within window, no message content'],['conversations','Active conversations','Distinct Market threads with messages in window'],['newConversations','New conversations','Market threads created within window'],['twoWay','Two-way private conversations','At least two distinct participants sent a message in the window'],['response','Response rate','Reliable response history/participant role definition not implemented']
  ]}
] as const;
export const snapshot = [
  ['listings','Public listings','Currently active public listings'],['buy','Buy now','Available priced stock'],['swap','Trade enabled','Available eligible trades'],['offerable','Open to offers','Available stock accepting offers'],['founder','Matt’s inventory','Verified founder account IDs'],['community','Other seller inventory','Accounts other than verified Matt; may include other founder accounts'],['unclassified','Unclassified','No verified founder mapping'],['viewsLifetime','Recorded views','Lifetime non-owner detail reads; approximate'],['followsLifetime','Saved pairs','Current follow relationships'],['uniqueFollowers','Unique followers','Distinct current follower accounts']
] as const;
export const queue = [
  ['openOffers','Open offers','Review active negotiations'],['orderDisputes','Order disputes','Resolve disputes before payout'],['tradeDisputes','Trade disputes','Review shipping and receipt issues'],['payouts','Payouts to review','Completed, not recorded paid; verify eligibility in operations'],['unshipped','Paid, not shipped','Check pending shipment'],['legacyTrades','Legacy completed trades','Missing verified receipts; reconcile manually']
] as const;
export const moneyKeys=new Set(['gmv','fees','contribution']);
export function display(key:string,n:number|null|undefined) {
  if(n==null||!Number.isFinite(n)) return '—';
  if(moneyKeys.has(key)) return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n/100);
  if(key==='conversion') return n.toFixed(1)+'%';
  return n.toLocaleString('en-US');
}
export function change(key:string,current:number|null|undefined,previous:number|null|undefined) {
  if(current==null||previous==null) return 'No comparison';
  if(key==='conversion') return (current-previous>=0?'+':'')+(current-previous).toFixed(1)+' pp';
  if(previous===0) return current===0?'No change':'From zero';
  return ((current-previous)/previous*100>=0?'+':'')+((current-previous)/previous*100).toFixed(0)+'% vs prior';
}

/** All changes compare known same-cohort values; zero baselines have no meaningful percentage. */
export function delta(key:string,current:number|null|undefined,previous:number|null|undefined) {
 if(current==null||previous==null||!Number.isFinite(current)||!Number.isFinite(previous))return {label:'No comparison',absolute:null,direction:'neutral'};
 const diff=current-previous, direction=diff>0?'up':diff<0?'down':'neutral';
 const signed=(s:string)=>diff>0?'+'+s:s;
 const absolute=key==='conversion'?signed(diff.toFixed(1))+' pp':signed(display(key,diff));
 const label=key==='conversion'?absolute:previous===0?(current===0?'No change':'From zero · % n/a'):signed((diff/Math.abs(previous)*100).toFixed(1))+'%';
 return {label,absolute,direction};
}
export function bucketLabel(b:TrendBucket,period:Period) {
 return new Intl.DateTimeFormat('en-US',{timeZone:zone,...(period==='day'?{hour:'numeric',minute:'2-digit',timeZoneName:'short'} as const:{month:'short',day:'numeric'} as const)}).format(new Date(b.start));
}
export const referencePhotos:Record<string,{url:string;alt:string}>={
 'Adidas Combat Speed III':{url:'/photos/combat-iii.jpg',alt:'Reference photo of a black Adidas Combat Speed III pair from Guild Market'},
 'ASICS EX-EO':{url:'/photos/ex-eo.jpg',alt:'Reference photo of a blue and red ASICS EX-EO shoe from Guild Market'},
 'Nike Freek':{url:'/photos/freek.jpg',alt:'Reference photo of a multicolor Nike Freek shoe from Guild Market'},
};
