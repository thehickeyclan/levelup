import {describe,it,expect,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {aggregateOwnerReport,loadOwnerReport,type Sources} from './owner-dashboard-data';
import {windows} from './owner-dashboard';
const w=windows(new Date('2026-12-30T17:00:00Z'),'day');
const owner='owner',other='other',past='2026-12-29T08:00:00+00:00',today='2026-12-30T08:00:00+00:00';
const active=[{id:'a',brand:'ASICS',model:'Aggressor',seller_id:owner,size:11,views_count:80,created_at:past,market_listing_images:[{display_order:0,public_url:'https://zbpjayhcnnasfddasnpi.supabase.co/storage/v1/object/public/market-listing-photos/a.jpg'}]},{id:'b',seller_id:other,brand:'Nike',model:'Freek',size:9,views_count:20,created_at:today}];
const order=(created_at:string,status:string)=>({created_at,status,buyer_id:'buyer',seller_id:owner,amount_cents:10000,platform_fee_cents:600});
const offer=(created_at:string,status:string)=>({created_at,status,buyer_id:'buyer',listing_id:'a',offer_type:'cash',expires_at:'2026-12-31T00:00:00Z',market_listings:{seller_id:owner}});
const fixture:Sources={active,stock:[],orders:[order(today,'paid'),order(past,'refunded')],offers:[offer(today,'accepted'),offer(past,'declined')],follows:[{created_at:today,listing_id:'a',follower_id:'f'}],messages:[{created_at:today,thread_id:'t'}],threads:[],attention:{}};
describe('owner report',()=>{
 it('date windows, real photo, snapshots vs period and no raw ids',()=>{
   const r=aggregateOwnerReport(fixture,w,'day',owner);
   expect(r.current).toMatchObject({offers:1,orders:1,gmv:10000,fees:600,views:null,followers:1,newListings:1,conversion:100,messages:1});
   expect(r.previous).toMatchObject({offers:1,orders:1,gmv:0,refunded:1,conversion:0});
   expect(r.inventory).toMatchObject({listings:2,viewsLifetime:100,founder:1,community:1});
   expect(r.topViewed?.[0]).toMatchObject({value:80,photo:active[0].market_listing_images![0].public_url});
   expect(r.topFollowed?.[0]?.value).toBe(1);
   expect(JSON.stringify(r)).not.toContain('buyer_id');
   expect(r.trend?.current.reduce((s,b)=>s+(b.offers??0),0)).toBe(r.current.offers);
 });
 it('traffic metadata uses only public active unlocked stock, with genuine title and sizes',()=>{
   const r=aggregateOwnerReport({...fixture,active:active.map((x,i)=>({...x,listing_type:'sell',title:i?'Private fallback':'Seller title'})),stock:[{id:'a',sizes:[9,10]}]},w,'day',owner);
   expect(r.publicListings).toEqual([{id:'a',title:'Seller title',size:'9, 10',photo:active[0].market_listing_images![0].public_url}]);
 });
 it('missing sources stay null, valid zero remains zero',()=>{
   const r=aggregateOwnerReport({...fixture,orders:null,offers:[],active:null,follows:null,messages:null},w,'day',owner);
   expect(r.current).toMatchObject({orders:null,offers:0,gmv:null,views:null,followers:null,messages:null});
   expect(r.topViewed).toBeNull();expect(r.topFollowed).toBeNull();
 });
 it('caps and errors never become truncated counts; all queries tenant scoped and omit content',async()=>{
   const queries: {table:string;select?:string;filters:string[]}[]=[];
   const db={from(table:string){const log={table,select:'',filters:[] as string[]};queries.push(log);let head=false;
     const q:any={select(s:string,options:any){log.select=s;head=!!options.head;return q},then(resolve:any){return resolve({error:null,data:head?null:[],count:head?0:1001})}};
     for(const method of ['eq','in','gte','lt','gt','is','order','limit'])q[method]=(...args:any[])=>{log.filters.push(method+':'+args[0]+':'+args[1]);return q;};return q;}};
   const r=await loadOwnerReport(db as any,w,'day',owner);
   expect(r.current.orders).toBeNull();expect(r.inventory.listings).toBeNull();expect(r.attention.openOffers).toBe(0);
   expect(queries.every(q=>q.filters.some(f=>f.includes('tenant_slug:guild')))).toBe(true);
   expect(queries.every(q=>!/(body|email|phone|address|fulfillment)/.test(q.select??''))).toBe(true);
 });
});
