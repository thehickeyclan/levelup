const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFileSync}=require('node:child_process');
const {Client}=require(process.env.GUILD_FIXTURE_PG_MODULE), bin=process.env.GUILD_FIXTURE_PG_BIN;
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'guild-minqa-')),sock=path.join(dir,'s'),db=path.join(dir,'db');fs.mkdirSync(sock);
const run=(cmd,args)=>execFileSync(path.join(bin,cmd),args,{stdio:'pipe'}), clients=[];let started=false;
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),listing=id(1),seller=id(2),buyer=id(3),other=id(4);
const scalar=async(c,s,args=[])=>Object.values((await c.query(s,args)).rows[0])[0];
async function client(name){const c=new Client({host:sock,port:55494,database:'postgres',user:'guild_fixture',application_name:name});await c.connect();clients.push(c);return c;}
async function waitLock(admin,name){for(let i=0;i<80;i++){if(Number(await scalar(admin,"select count(*) from pg_stat_activity where application_name=$1 and wait_event_type='Lock'",[name]))===1)return;await new Promise(r=>setTimeout(r,50));}throw Error('No observed lock for '+name);}
(async()=>{try{
run('initdb',['-D',db,'--auth=trust','--no-locale','-U','guild_fixture']);run('pg_ctl',['-D',db,'-o',"-h '' -k "+sock+" -p 55494",'-l',path.join(dir,'log'),'start']);started=true;
const admin=await client('admin'),a=await client('seller'),b=await client('buyer'),c=await client('price');
await admin.query(`create role anon;create role authenticated;create role service_role;
create table market_listings(id uuid primary key,tenant_slug text,seller_id uuid,status text,price_cents integer,accepts_offers boolean,locked_buyer_id uuid);
create table market_offers(id uuid primary key,tenant_slug text,listing_id uuid,buyer_id uuid,offer_type text,amount_cents integer,status text,message text,expires_at timestamptz);
grant select,insert,update on market_listings,market_offers to service_role;`);
await admin.query("insert into market_listings values($1,'guild',$2,'active',10000,true,null)",[listing,seller]);
await admin.query("insert into market_offers values($1,'guild',$2,$3,'cash',3000,'countered','GUILD_QUOTE_REQUIRED_V1',now()-interval '1 hour')",[id(11),listing,buyer]);
await admin.query(fs.readFileSync(path.join(__dirname,'migration.sql'),'utf8'));
for(const x of [a,b,c])await x.query('set role service_role');
const set=(x,n,actor=seller,tenant='guild')=>scalar(x,'select guild_minimum_offer_set($1,$2,$3,$4,false)',[tenant,listing,actor,n]);
const get=(x,actor=seller,tenant='guild')=>scalar(x,'select guild_minimum_offer_get($1,$2,$3)',[tenant,listing,actor]);
const offer=(x,n,type='cash',amount=5000)=>x.query("insert into market_offers values($1,'guild',$2,$3,$4,$5,'countered','GUILD_QUOTE_REQUIRED_V1',now()+interval '1 hour')",[id(n),listing,buyer,type,amount]);
const price=(x,n)=>x.query('update market_listings set price_cents=$1 where id=$2',[n,listing]);
assert.equal(await get(a),null);await assert.rejects(get(a,other));await assert.rejects(get(a,seller,'other'));
await a.query('begin');assert.equal(await set(a,6000),6000);
const rejected=offer(b,12,'cash',5999).then(()=>false,e=>e.message==='GUILD_CASH_OFFER_UNAVAILABLE');
await waitLock(admin,'buyer');await a.query('commit');assert.equal(await rejected,true);
assert.equal(await scalar(admin,'select count(*)::int from market_offers'),1);assert.equal(await scalar(admin,'select status from market_offers where id=$1',[id(11)]),'countered');
await offer(b,13,'cash_and_trade',1000);await offer(b,14,'trade',null);
await b.query('begin');await offer(b,15,'cash',6000);const raise=set(a,7000);await waitLock(admin,'seller');await b.query('commit');assert.equal(await raise,7000);assert.equal(await scalar(admin,'select amount_cents from market_offers where id=$1',[id(15)]),6000);
await a.query('begin');await set(a,8500);const lowPrice=price(c,8000).then(()=>false,e=>e.message==='GUILD_MINIMUM_INVALID');await waitLock(admin,'price');await a.query('commit');assert.equal(await lowPrice,true);
await c.query('begin');await price(c,9000);const highFloor=set(a,9500).then(()=>false,e=>e.message==='GUILD_MINIMUM_INVALID');await waitLock(admin,'seller');await c.query('commit');assert.equal(await highFloor,true);assert.equal(await get(a),8500);
await set(a,null);await offer(b,16,'cash',2500);
// Adversarial case: stale eligibility after listing lock/reservation changes.
await a.query('begin');await a.query('update market_listings set locked_buyer_id=$1 where id=$2',[other,listing]);
const stale=offer(b,17,'cash',3000).then(()=>true,()=>false);await waitLock(admin,'buyer');await a.query('commit');const insertedWhileLocked=await stale;
console.log('Stale eligibility after competing reservation: '+(insertedWhileLocked?'FAIL (offer inserted)':'PASS (rejected)'));
await c.query('reset role');await c.query('set role authenticated');await assert.rejects(get(c));await assert.rejects(c.query('select * from guild_private_minimum_offers'));await c.query('reset role');await c.query('set role anon');await assert.rejects(get(c));await assert.rejects(c.query('select * from guild_private_minimum_offers'));
console.log('PASS: '+await scalar(admin,'show server_version')+'; four observed competing lock waits; seller update wins/rejected cash zero writes, cash insert wins and retained, both asking price races, mixed/pure trade unaffected, clear, tenant and actor denied, direct table denied.');assert.equal(insertedWhileLocked,false,'Cash guard must reject after a competing reservation');
}finally{await Promise.all(clients.map(c=>c.end().catch(()=>{})));if(started)run('pg_ctl',['-D',db,'-m','immediate','stop']);fs.rmSync(dir,{recursive:true,force:true});}})().catch(e=>{console.error(e);process.exitCode=1;});
