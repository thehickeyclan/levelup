// Genuine isolated multi-client PostgreSQL; no external connection, no credentials.
import {mkdtempSync,mkdirSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const bin=process.env.GUILD_FIXTURE_PG_BIN, modulePath=process.env.GUILD_FIXTURE_PG_MODULE;
const lite=process.env.PGLITE_MODULE;
if(!lite&&(!bin||!modulePath))throw Error('Set exact local PostgreSQL binary and pg module paths');
const Client=lite?null:createRequire(import.meta.url)(modulePath).Client;
let embedded;
const tmp=mkdtempSync(join(tmpdir(),'guild-pay-')),sock=join(tmp,'s'),dir=join(tmp,'db');
mkdirSync(sock);const port=55493;let started=false;const clients=[];
const run=(cmd,args)=>execFileSync(join(bin,cmd),args,{stdio:'pipe',env:{...process.env,LC_ALL:'C'}});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const seller=uuid(1),buyer=uuid(2),other=uuid(3),listing=uuid(4),legacy=uuid(5),t='fixture';
async function conn(name){const c=new Client({host:sock,port,database:'postgres',user:'guild_fixture',application_name:name});await c.connect();clients.push(c);return c;}
const migration=(name)=>readFileSync(new URL('./qa-fixtures/'+name,import.meta.url),'utf8');
try{
 if(lite){const {PGlite}=await import(pathToFileURL(lite).href);embedded=new PGlite();}
 else {run('initdb',['-D',dir,'--auth=trust','--no-locale','-U','guild_fixture']);
 run('pg_ctl',['-D',dir,'-o',`-h '' -k ${sock} -p ${port}`,'-l',join(tmp,'server.log'),'start']);started=true;}
 const admin=embedded??await conn('manual_admin'),a=embedded??await conn('manual_holder'),b=embedded??await conn('manual_retry'),c=embedded??await conn('manual_competing');
 const multi=async(sql)=>lite?admin.exec(sql):admin.query(sql);
 await multi(`create role anon;create role authenticated;create role service_role bypassrls;create table public.market_listings(id uuid primary key,tenant_slug text,seller_id uuid,listing_type text,status text,accepts_offers boolean,locked_buyer_id uuid,locked_at timestamptz,price_cents integer);
 create table public.market_listing_sizes(listing_id uuid,size_us numeric,quantity integer);
 create table public.market_offers(id uuid primary key,tenant_slug text,listing_id uuid,buyer_id uuid,status text,offer_type text,amount_cents integer,message text,expires_at timestamptz,accepted_order_id uuid,accepted_trade_id uuid);
 grant select,update,insert on public.market_listings,public.market_offers to service_role,authenticated;
 grant select on public.market_listing_sizes to service_role,authenticated;`);
 await admin.query('insert into market_listings values($1,$2,$3,\'sell\',\'active\',true,null,null,10000)',[listing,t,seller]);
 await admin.query('insert into market_offers values($1,$2,$3,$4,\'pending\',\'cash\',5000,null,now()+interval \'1 hour\',null,null)',[legacy,t,listing,other]);
 const baseline=(await admin.query('select row_to_json(o) as v from market_offers o where id=$1',[legacy])).rows[0].v;
 await multi(migration('20261231123000_market_manual_postage_draft.sql'));await multi(migration('20261231123100_market_manual_payment_draft.sql'));
 for(const x of (lite?[a]:[a,b,c]))await x.query('set role service_role');
 const val=async(x,sql,args)=> (await x.query(sql,args)).rows[0].s;
 let r=await val(a,'select market_manual_buy_now($1,$2,$3) as s',[t,listing,buyer]);
 const id=r.offerId,now=Date.now(),deadline=now+3600000;
 async function advance(next,actor){r=await val(a,'select market_manual_advance($1,$2,$3,$4,$5,$6) as s',[t,id,actor,r.revision,JSON.stringify(next),next.destination?.addressRef&&!r.destination?.addressRef?'encrypted-fixture':null]);}
 await advance({...r,revision:2,stage:'quote',destination:{city:'Fixture',state:'NC',zip:'27601'},deadline},buyer);
 await advance({...r,revision:3,stage:'tax',rate:{carrier:'USPS',cents:845,expiresAt:deadline,tracked:true},deadline},seller);
 await advance({...r,revision:4,destination:{...r.destination,addressRef:'ref'},deadline},buyer);
 await advance({...r,revision:5,stage:'payment',tax:{calculationId:'taxcalc_fixture',addressRef:'ref',revision:4,itemCents:10000,postageCents:845,cents:800,expiresAt:deadline,currency:'USD'},totalCents:11645,deadline},buyer);
 const prepare=(x,actor=buyer,total=11645)=>val(x,'select market_manual_prepare_payment($1,$2,$3,$4,$5) as s',[t,id,actor,5,total]);
 await assert.rejects(prepare(c,other));await assert.rejects(prepare(c,buyer,10000));
 await a.query('begin');const first=await prepare(a);
 if(lite){await a.query('commit');assert.deepEqual(await prepare(b),first);await assert.rejects(prepare(c,buyer,11644));} else {
 const retry=prepare(b),competing=prepare(c,buyer,11644).then(()=>false,()=>true);
 let locked=0;
 for(let i=0;i<40;i++){locked=Number((await admin.query("select count(*) from pg_stat_activity where application_name in ('manual_retry','manual_competing') and wait_event_type='Lock'")).rows[0].count);if(locked===2)break;await new Promise(x=>setTimeout(x,50));}
 assert.equal(locked,2);await a.query('commit');assert.deepEqual(await retry,first);assert.equal(await competing,true);}
 r=first;assert.equal((await admin.query('select count(*) from market_manual_payment_orders')).rows[0].count, lite?1:'1');
 assert.equal((await admin.query('select seller_proceeds_cents from market_manual_payment_orders')).rows[0].seller_proceeds_cents,10145);
 r=await val(a,'select market_manual_attach_session($1,$2,$3,$4) as s',[t,id,r.orderId,'cs_test_fixture']);
 await assert.rejects(val(b,'select market_manual_attach_session($1,$2,$3,$4) as s',[t,id,r.orderId,'cs_test_other']));
 const ev=(x,event,kind,payment,tax,total=11645)=>val(x,'select market_manual_provider_event($1,$2,$3,$4,$5,$6,$7,$8,$9) as s',[t,id,r.orderId,event,kind,r.sessionId,payment,total,tax]);
 await assert.rejects(ev(c,'evt_wrong','paid','pi_fixture','tax_fixture',10000));
 await a.query('begin');const paid=await ev(a,'evt_fixture','paid','pi_fixture','tax_fixture');const duplicate=lite?null:ev(b,'evt_fixture','paid','pi_fixture','tax_fixture');await a.query('commit');assert.deepEqual(lite?await ev(b,'evt_fixture','paid','pi_fixture','tax_fixture'):await duplicate,paid);r=paid;
 assert.equal((await admin.query('select count(*) from market_manual_payment_events')).rows[0].count, lite?1:'1');
 const fulfill=(x,actor,action,tracking=null)=>val(x,'select market_manual_fulfill($1,$2,$3,$4,$5,$6) as s',[t,id,actor,r.revision,action,tracking]);
 await assert.rejects(fulfill(c,buyer,'ship','ABC123456'));r=await fulfill(a,seller,'ship','ABC123456');assert.equal(r.stage,'shipped');
 await assert.rejects(fulfill(c,seller,'receipt'));r=await fulfill(a,buyer,'receipt');assert.equal(r.stage,'completed');
 assert.equal((await admin.query('select status from market_listings where id=$1',[listing])).rows[0].status,'sold');
 r=await ev(a,'evt_refund','refunded','pi_fixture','tax_reversal_fixture');assert.equal(r.stage,'refunded');assert.equal((await admin.query('select status from market_listings where id=$1',[listing])).rows[0].status,'sold');
 // A second synthetic deal exercises automatic pre-payment expiry, not a provider-dependent order.
 const expiryListing=uuid(9);
 await admin.query("insert into market_listings values($1,$2,$3,'sell','active',true,null,null,10000)",[expiryListing,t,seller]);
 const expiredDeal=await val(a,'select market_manual_buy_now($1,$2,$3) as s',[t,expiryListing,buyer]);
 await admin.query("update market_manual_postage_deals set state=jsonb_set(state,'{deadline}','1') where offer_id=$1",[expiredDeal.offerId]);
 assert.equal(await val(a,'select market_manual_expire_unpaid($1,10) as s',[t]),1);
 assert.equal((await admin.query('select locked_buyer_id from market_listings where id=$1',[expiryListing])).rows[0].locked_buyer_id,null);
 assert.equal((await admin.query('select state from market_manual_postage_deals where offer_id=$1',[expiredDeal.offerId])).rows[0].state.stage,'expired');
 const after=(await admin.query("select row_to_json(o)::jsonb-'postage_policy'-'manual_buy_now' as v from market_offers o where id=$1",[legacy])).rows[0].v;assert.deepEqual(after,baseline);
 await c.query('reset role');await c.query('set role authenticated');await assert.rejects(c.query('select * from market_manual_payment_orders'));
 console.log('PASS: '+(lite?'PGlite single-session':'PostgreSQL multi-session')+' '+(await admin.query('show server_version')).rows[0].server_version+'; '+(lite?'no concurrency proof':'actual independent lock waits=2')+', one confirmed order, mismatched total and actor denied, session uniqueness, duplicate event, seller tracking, buyer receipt, full refund state, automatic pre-payment expiry, historic offer unchanged, private ledger denied. Provider IDs are fixtures; no Stripe transaction.');
}finally{if(embedded)await embedded.close();for(const c of clients)await c.end().catch(()=>{});if(started)run('pg_ctl',['-D',dir,'-m','immediate','stop']);rmSync(tmp,{recursive:true,force:true});}
