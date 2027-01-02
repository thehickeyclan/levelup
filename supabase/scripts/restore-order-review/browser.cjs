// Synthetic Chrome rendering, no remote requests. Run from repository root.
const {chromium}=require(process.env.PW || 'playwright-core'), assert=require('node:assert/strict');
const script=require('esbuild').buildSync({bundle:true,write:false,jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
  plugins:[],stdin:{resolveDir:process.cwd(),loader:'tsx',contents:`
import {createRoot} from 'react-dom/client';
import {MarketBrowseClient} from './app/(market)/market/market-browse-client';
createRoot(document.getElementById('root')).render(<MarketBrowseClient signedIn={location.search==='?member'} initialListings={window.fixture}/>);
`},alias:{react:require('node:path').dirname(require.resolve('react')),...Object.fromEntries(['next/navigation','next/link','@/components/market/market-sub-nav','@/components/market/market-filters','@/components/market/market-stories','@/components/market/collector-card'].map(k=>[k,__dirname+'/fixture.tsx']))}}).outputFiles[0].text;
(async()=>{
 const b=await chromium.launch({channel:'chrome'});
 try{for(const width of [390,1366])for(const member of [false,true]){
 const page=await b.newPage({viewport:{width,height:850}});page.on('pageerror',e=>console.error(e.message));
 const rows=['edit','new','restore'].map((id,i)=>({id,model:id,brand:'Synthetic',size:10,condition:'good',listing_type:'sell',price_cents:5000,created_at:'2027-01-0'+(3-i)+'T00:00:00Z',last_published_at:i?'2027-01-0'+(4+i)+'T00:00:00Z':null,updated_at:i?null:'2027-01-08T00:00:00Z'}));
 let reply;const hold=new Promise(r=>reply=r);
 await page.route('**/*',async r=>{
 const u=new URL(r.request().url());if(u.origin!=='https://fixture.invalid')return r.abort();
 if(u.pathname==='/api/market/discover'){await hold;return r.fulfill({json:{listings:rows,more:false}})}
 if(u.pathname==='/app.js')return r.fulfill({contentType:'application/javascript',body:script});
 if(u.pathname.startsWith('/api/'))return r.fulfill({json:{}});
 return r.fulfill({contentType:'text/html',body:'<div id="root"></div><script>window.fixture='+JSON.stringify(rows)+'</script><script src="/app.js"></script>'});
 });
 await page.goto('https://fixture.invalid/market'+(member?'?member':''));
 const links=page.locator('a[href^="/market/listing/"]');
 await links.first().waitFor({timeout:4500});
 const order=async()=>assert.deepEqual(await links.evaluateAll(xs=>xs.map(x=>x.pathname.split('/').pop())),['restore','restore','new','new','edit','edit']);
 await order();const ready=page.waitForResponse(r=>r.url().includes('/discover?type=latest')||r.url().includes('type=latest'),{timeout:5000});reply();await ready;await page.waitForLoadState('networkidle');await order();
 console.log('PASS',width,member?'member':'guest','initial + discovery');await page.close();
 }}finally{await b.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
