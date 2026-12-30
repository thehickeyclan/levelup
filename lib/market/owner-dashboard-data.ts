import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { primaryListingImageUrl, type MarketListingImageRow } from './listing-images';
import type { Metrics, Report, Shoe, Window, Period, TrendBucket } from './owner-dashboard';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';

const LIMIT=1000;
const tenant='guild';
const threadTypes=['listing_dm','listing_qa','offer','order','trade'];
type Row=Record<string,any>;
type Result={data:unknown;error:unknown;count:number|null};
async function bounded(query:PromiseLike<Result>):Promise<Row[]|null>{
  try {
    const r=await query;
    return !r.error && Array.isArray(r.data) && typeof r.count==='number' && r.count<=LIMIT && r.count===r.data.length ? r.data : null;
  } catch {return null;}
}
const inWindow=(r:Row,lo:string,hi:string)=>Date.parse(r.created_at)>=Date.parse(lo) && Date.parse(r.created_at)<Date.parse(hi);
const paid=(r:Row)=>['paid','shipped','delivered','completed'].includes(r.status);
const num=(x:unknown)=>typeof x==='number'&&Number.isFinite(x)?x:0;
const unique=(values:unknown[])=>new Set(values.filter(v=>typeof v==='string'&&v)).size;
const name=(r:Row)=>[r.brand,r.model].filter(Boolean).join(' ')||'Unspecified model';
const one=(r:any)=>Array.isArray(r)?r[0]:r;
const sum=(rows:Row[],key:string)=>rows.reduce((s,r)=>s+num(r[key]),0);
const byDate=(r:Row[]|null,lo:string,hi:string)=>r?.filter(x=>inWindow(x,lo,hi))??null;
const statuses=(rows:Row[]|null,status:string)=>rows?rows.filter(r=>r.status===status).length:null;
const segment=(id:string,owner:string)=>id===owner?'Matt':'Other sellers';
const isOpen=(r:Row,asof:string)=>r.status==='pending' && Date.parse(r.expires_at)>Date.parse(asof);
const photo=(r:Row)=> {
  const url=primaryListingImageUrl(r.market_listing_images as MarketListingImageRow[]);
  try {const u=new URL(url??'');return u.protocol==='https:' && u.hostname==='zbpjayhcnnasfddasnpi.supabase.co' && u.pathname.includes('/storage/v1/object/public/market-listing-photos/')?u.href:undefined;}catch{return undefined;}
};
export type Sources={active:Row[]|null;stock:Row[]|null;orders:Row[]|null;offers:Row[]|null;follows:Row[]|null;messages:Row[]|null;threads:Row[]|null;attention:Metrics};
function bucketBounds(lo:string,hi:string,period:Period){
  const a=new Date(lo), end=new Date(hi), out:{start:string;end:string}[]=[];
  let cursor=a;
  while(cursor<end&&out.length<32){
    let next:Date;
    if(period==='day') next=new Date(cursor.getTime()+3600000);
    else {const local=toZonedTime(cursor,'America/New_York');local.setDate(local.getDate()+1);next=fromZonedTime(local,'America/New_York');}
    if(next<=cursor)break;
    next=new Date(Math.min(next.getTime(),end.getTime()));
    out.push({start:cursor.toISOString(),end:next.toISOString()});cursor=next;
  }
  return out;
}
export function aggregateOwnerReport(s:Sources,w:Window,period:Period,owner:string):Report {
  const snapshot=s.active, stock=s.stock;
  const listings=new Map((snapshot??[]).map(r=>[r.id,r]));
  const stockMap=new Map((stock??[]).map(r=>[r.id,r]));
  const metric=(lo:string,hi:string):Metrics=>{
    const o=byDate(s.orders,lo,hi),f=byDate(s.offers,lo,hi),l=byDate(snapshot,lo,hi),fo=byDate(s.follows,lo,hi),m=byDate(s.messages,lo,hi),t=byDate(s.threads,lo,hi);
    const accepted=statuses(f,'accepted');
    const paidRows=o?.filter(paid);
    return {
      buyers:o&&f?unique([...o.map(r=>r.buyer_id),...f.map(r=>r.buyer_id)]):null,
      sellers:o&&f&&l?unique([...o.map(r=>r.seller_id),...f.map(r=>one(r.market_listings)?.seller_id),...l.map(r=>r.seller_id)]):null,
      newBuyers:null,newSellers:null,views:null,newListings:l?.length??null,
      newFollows:fo?.length??null,followers:fo?unique(fo.map(r=>r.follower_id)):null,
      offers:f?.length??null,cash:f?f.filter(r=>r.offer_type==='cash').length:null,trade:f?f.filter(r=>r.offer_type==='trade').length:null,both:f?f.filter(r=>r.offer_type==='cash_and_trade').length:null,
      accepted,open:f?f.filter(r=>isOpen(r,w.end)).length:null,expired:f?f.filter(r=>r.status==='expired'||(r.status==='pending'&&Date.parse(r.expires_at)<=Date.parse(w.end))).length:null,declined:statuses(f,'declined'),countered:statuses(f,'countered'),
      conversion:f?.length&&accepted!==null?100*accepted/f.length:null,
      offerPaid:null,offerCompleted:null,
      founderOffers:f?f.filter(r=>one(r.market_listings)?.seller_id===owner).length:null,
      communityOffers:f?f.filter(r=>one(r.market_listings)?.seller_id&&one(r.market_listings)?.seller_id!==owner).length:null,
      orders:o?.length??null,paid:o?o.filter(r=>paid(r)&&r.status!=='completed').length:null,complete:statuses(o,'completed'),pending:statuses(o,'pending_payment'),refunded:statuses(o,'refunded'),disputed:statuses(o,'disputed'),
      gmv:paidRows?sum(paidRows,'amount_cents'):null,fees:paidRows?sum(paidRows,'platform_fee_cents'):null,contribution:null,tradesCompleted:null,
      messages:m?.length??null,conversations:m?unique(m.map(r=>r.thread_id)):null,newConversations:t?.length??null,twoWay:null,response:null,
    };
  };
  const trend=(lo:string,hi:string)=>bucketBounds(lo,hi,period).map((b,index):TrendBucket=>{
    const v=metric(b.start,b.end);
    return {...b,index,fees:v.fees,gmv:v.gmv,orders:v.orders,offers:v.offers,messages:v.messages};
  });
  const rank=(rows:Shoe[])=>rows.filter(r=>r.value>0).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name)).slice(0,8);
  const listingShoe=(r:Row,value:number):Shoe=>({name:name(r),size:r.size==null?undefined:String(r.size),segment:segment(r.seller_id,owner),value,photo:photo(r)});
  const followsBy=new Map<string,number>();
  for(const r of s.follows??[]) followsBy.set(r.listing_id,(followsBy.get(r.listing_id)??0)+1);
  const topViewed=snapshot?rank(snapshot.map(r=>listingShoe(r,num(r.views_count)))):null;
  const topFollowed=snapshot&&s.follows?rank(snapshot.map(r=>listingShoe(r,followsBy.get(r.id)??0))):null;
  const activeOffers=byDate(s.offers,w.start,w.end);
  const offerCounts=new Map<string,Row[]>();
  for(const r of activeOffers??[]) offerCounts.set(r.listing_id,[...(offerCounts.get(r.listing_id)??[]),r]);
  const topOffers=snapshot&&activeOffers?rank([...offerCounts].flatMap(([id,rows])=>{
    const l=listings.get(id);return l?[{...listingShoe(l,rows.length),cash:rows.filter(r=>r.offer_type==='cash').length,trade:rows.filter(r=>r.offer_type==='trade').length,both:rows.filter(r=>r.offer_type==='cash_and_trade').length}]:[];
  })):null;
  const tally=(rows:Shoe[])=>{
    const counts=new Map<string,Shoe>();for(const r of rows){const key=JSON.stringify([r.name,r.size]);const prev=counts.get(key);counts.set(key,{...r,value:r.value+(prev?.value??0)});}
    return [...counts.values()].sort((a,b)=>b.value-a.value).slice(0,10);
  };
  const supply=stock&&snapshot?tally(stock.flatMap(r=>r.buy||r.swap||r.offers?(r.sizes??[]).map((size:unknown)=>({name:name(r),size:String(size),value:1,photo:photo(listings.get(r.id)??{})})):[])):null;
  const demand=activeOffers&&stock&&snapshot?tally(activeOffers.flatMap(r=>{const l=listings.get(r.listing_id),st=stockMap.get(r.listing_id);return l?[{name:name(l),size:st?.sizes?.length===1?String(st.sizes[0]):'Unspecified / multiple',value:1,photo:photo(l)}]:[]})):null;
  return {publicListings:snapshot&&stock?snapshot.filter(r=>stockMap.has(r.id)&&['sell','trade','collection','vault'].includes(r.listing_type)).map(r=>({id:r.id,title:r.title||name(r),size:stockMap.get(r.id)?.sizes?.join(', ')||(r.size==null?undefined:String(r.size)),photo:photo(r)})):null,current:metric(w.start,w.end),previous:metric(w.previousStart,w.previousEnd),trend:{current:trend(w.start,w.end),previous:trend(w.previousStart,w.previousEnd)},founderConfigured:true,
    inventory:{listings:snapshot?.length??null,buy:stock?stock.filter(r=>r.buy).length:null,swap:stock?stock.filter(r=>r.swap).length:null,offerable:stock?stock.filter(r=>r.offers).length:null,
      founder:snapshot?snapshot.filter(r=>r.seller_id===owner).length:null,community:snapshot?snapshot.filter(r=>r.seller_id!==owner).length:null,unclassified:0,
      viewsLifetime:snapshot?sum(snapshot,'views_count'):null,followsLifetime:s.follows?.length??null,uniqueFollowers:s.follows?unique(s.follows.map(r=>r.follower_id)):null},
    attention:s.attention,topViewed,topFollowed,topOffers,supply,demand};
}
/** Called only within the existing authenticated Market admin server route after exact owner gate.
 * No new grants, RPC, service client creation or raw user/contact/message body reads.
 * Row caps are checked against exact count; truncated or failed data is never treated as zero. */
export async function loadOwnerReport(db:SupabaseClient,w:Window,period:Period,owner:string):Promise<Report>{
  const date=(q:any)=>q.gte('created_at',w.previousStart).lt('created_at',w.end).order('id').limit(LIMIT);
  const rows=(q:any)=>bounded(q.order('id').limit(LIMIT));
  const count=async(q:PromiseLike<{count:number|null;error:unknown}>)=>{try{const r=await q;return r.error?null:r.count;}catch{return null;}};
  const [active,stock,orders,offers,follows,messages,threads,openOffers,orderDisputes,tradeDisputes,payouts,unshipped]=await Promise.all([
    rows(db.from('market_listings').select('id,seller_id,brand,model,title,listing_type,size,created_at,views_count,market_listing_images(public_url,clean_public_url,use_clean,display_order)',{count:'exact'}).eq('tenant_slug',tenant).eq('status','active')),
    rows(db.from('market_stock').select('id,brand,model,sizes,buy,swap,offers',{count:'exact'}).eq('tenant_slug',tenant)),
    bounded(date(db.from('market_orders').select('id,buyer_id,seller_id,status,amount_cents,platform_fee_cents,created_at',{count:'exact'}).eq('tenant_slug',tenant))),
    bounded(date(db.from('market_offers').select('id,buyer_id,listing_id,status,offer_type,expires_at,created_at,market_listings!listing_id!inner(seller_id,tenant_slug)',{count:'exact'}).eq('tenant_slug',tenant).eq('market_listings.tenant_slug',tenant))),
    rows(db.from('market_listing_follows').select('id,follower_id,listing_id,created_at,market_listings!inner(tenant_slug,status)',{count:'exact'}).eq('market_listings.tenant_slug',tenant).eq('market_listings.status','active')),
    bounded(date(db.from('guild_messages').select('id,thread_id,created_at,guild_threads!inner(tenant_slug,thread_type)',{count:'exact'}).eq('guild_threads.tenant_slug',tenant).in('guild_threads.thread_type',threadTypes))),
    bounded(date(db.from('guild_threads').select('id,created_at',{count:'exact'}).eq('tenant_slug',tenant).in('thread_type',threadTypes))),
    count(db.from('market_offers').select('id',{count:'exact',head:true}).eq('tenant_slug',tenant).eq('status','pending').gt('expires_at',w.end)),
    count(db.from('market_orders').select('id',{count:'exact',head:true}).eq('tenant_slug',tenant).eq('status','disputed')),
    count(db.from('market_trades').select('id',{count:'exact',head:true}).eq('tenant_slug',tenant).eq('status','disputed')),
    count(db.from('market_orders').select('id',{count:'exact',head:true}).eq('tenant_slug',tenant).eq('status','completed').is('seller_paid_at',null)),
    count(db.from('market_orders').select('id',{count:'exact',head:true}).eq('tenant_slug',tenant).eq('status','paid').is('shipped_at',null)),
  ]);
  return aggregateOwnerReport({active,stock,orders,offers,follows,messages,threads,attention:{openOffers,orderDisputes,tradeDisputes,payouts,unshipped,legacyTrades:null}},w,period,owner);
}
