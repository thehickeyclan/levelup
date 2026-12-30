import 'server-only';
import {
  WRESTLING_GUILD_VERCEL_PROJECT_ID,
  WRESTLING_GUILD_VERCEL_TEAM_ID,
  WRESTLING_GUILD_VERCEL_TEAM_SLUG,
} from '@/lib/vercel-analytics-config';
import type { Window, PublicListing, Traffic, TrafficCounts, TrafficPeriod } from './owner-dashboard';

const ROOT='https://api.vercel.com/v1/query/web-analytics/';
const LIMIT=100;
// Both official endpoints default to production. Explicit environment string returned false zeros.
const US="country eq 'US'";
const MARKET=US+" and (requestPath eq '/market' or startswith(requestPath, '/market/'))";
const DETAIL=US+" and route eq '/market/listing/[id]'";
const HOUR=3600000;
const floor=(s:string)=>Math.floor(Date.parse(s)/HOUR)*HOUR;
const format=(ms:number)=>new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',hour:'numeric',minute:'2-digit',timeZoneName:'short'}).format(ms);
export function trafficWindows(w:Window) {
  const current={start:Date.parse(w.start),end:floor(w.end)};
  const prior={start:Date.parse(w.previousStart),end:Math.min(floor(w.previousEnd),Date.parse(w.previousStart)+Math.max(0,current.end-current.start))};
  return {current,prior};
}
type Bounds={start:number;end:number};
type Result={ok:true;data:unknown;limit:number}|{ok:false;reason:string};
const valid=(x:unknown):x is number=>typeof x==='number'&&Number.isSafeInteger(x)&&x>=0;
function counts(v:unknown):TrafficCounts|null {
  if(!v||typeof v!=='object')return null;
  const r=v as Record<string,unknown>, pageviews=r.pageviews??r.pageViews;
  return valid(r.visitors)&&valid(pageviews)&&r.visitors<=pageviews?{visitors:r.visitors,pageviews}:null;
}
async function query(token:string,path:'visits/count'|'visits/aggregate',bounds:Bounds,filter:string,limit=LIMIT,by:'country'|'requestPath'='requestPath'):Promise<Result>{
  if(bounds.end<=bounds.start)return {ok:false,reason:'No complete reporting hour yet'};
  for(const scope of [{teamId:WRESTLING_GUILD_VERCEL_TEAM_ID},{slug:WRESTLING_GUILD_VERCEL_TEAM_SLUG}]){
    try{
      const params=new URLSearchParams({projectId:WRESTLING_GUILD_VERCEL_PROJECT_ID,since:new Date(bounds.start).toISOString(),until:new Date(bounds.end-1).toISOString(),filter});
      if(scope.teamId)params.set('teamId',scope.teamId);else params.set('slug',scope.slug!);
      if(path==='visits/aggregate'){params.set('by',by);params.set('limit',String(limit));}
      const res=await fetch(ROOT+path+'?'+params,{method:'GET',headers:{Authorization:'Bearer '+token},cache:'no-store',signal:AbortSignal.timeout(6000),redirect:'error'});
      if(!res.ok){
        if(path==='visits/aggregate'&&res.status===400&&limit>10)return query(token,path,bounds,filter,limit===LIMIT?50:10,by);
        if(scope.teamId&&[401,403,404].includes(res.status))continue;
        return {ok:false,reason:'Vercel HTTP '+res.status};
      }
      const payload=await res.json();
      if(!payload||!Object.hasOwn(payload,'data'))return {ok:false,reason:'Unexpected Vercel response'};
      return {ok:true,data:payload.data,limit};
    }catch{return {ok:false,reason:'Vercel request unavailable'};}
  }
  return {ok:false,reason:'Vercel access unavailable'};
}
// Production count endpoint returned false zeros for ISO ET windows while aggregate returned real rows.
 // An exact US filter grouped by country yields one deduplicated group, never summed across dimensions.
function countryCounts(data:unknown):TrafficCounts|null {
  if(!Array.isArray(data))return null;
  if(data.length===0)return {visitors:0,pageviews:0};
  if(data.length!==1||data[0]?.country!=='US')return null;
  return counts(data[0]);
}
function pathCounts(data:unknown,limit=LIMIT) {
  if(!Array.isArray(data))return null;
  const map=new Map<string,TrafficCounts>();let partial=data.length>=limit;
  for(const row of data){
    if(!row||typeof row.requestPath!=='string')return null;
    if(row.requestPath.toLowerCase()==='others'){partial=true;continue;}
    const c=counts(row);
    if(!c||map.has(row.requestPath))return null;
    map.set(row.requestPath,c);
  }
  return {map,partial};
}
const emptyPeriod=(b:Bounds,reason:string):TrafficPeriod=>({label:b.end>b.start?format(b.start)+' – '+format(b.end):'No completed hour',site:null,market:null,detail:null,issues:[reason]});
/** Owner route only. No token or provider payload leaves this module. No shared cache.
 * Distinct visitors are requested once per complete scope, never added across paths or time.
 * Aggregate has a documented limit/Others bucket, no cursor; omitted paths are unknown when truncated.
 */
export async function loadOwnerTraffic(w:Window,listings:PublicListing[]|null):Promise<Traffic>{
  const {current,prior}=trafficWindows(w);
  const token=process.env.VERCEL_ACCESS_TOKEN?.trim()||process.env.VERCEL_TOKEN?.trim();
  if(!token)return {current:emptyPeriod(current,'Vercel credential unavailable'),prior:emptyPeriod(prior,'Vercel credential unavailable'),rows:null,partial:false};
  async function period(b:Bounds){
    if(b.end<=b.start)return {metrics:emptyPeriod(b,'No complete reporting hour yet'),paths:null};
    const result=await Promise.all([query(token!,'visits/aggregate',b,US,10,'country'),query(token!,'visits/aggregate',b,MARKET,10,'country'),query(token!,'visits/aggregate',b,DETAIL,10,'country'),query(token!,'visits/aggregate',b,DETAIL)]);
    const issues:string[]=[];
    const values=result.slice(0,3).map((r,i)=>{const v=r.ok?countryCounts(r.data):null;if(!v)issues.push(['Site','Market','Listing details'][i]+': '+(r.ok?'Unexpected counts':r.reason));return v;});
    const grouped=result[3];let paths=grouped.ok?pathCounts(grouped.data,grouped.limit):null;
    if(paths&&values[2]){const views=[...paths.map.values()].reduce((sum,c)=>sum+c.pageviews,0);if(views>values[2].pageviews||(!paths.partial&&views!==values[2].pageviews)){issues.push('Listing totals and path breakdown disagree');values[2]=null;paths=null;}}
    if(values[0]&&values.slice(1).some(v=>v&&(v.visitors>values[0]!.visitors||v.pageviews>values[0]!.pageviews))){issues.push('Site and route totals disagree');values[0]=null;}
    if(!paths)issues.push('Individual listings: '+(grouped.ok?'Unexpected counts':grouped.reason));
    return {metrics:{label:format(b.start)+' – '+format(b.end),site:values[0],market:values[1],detail:values[2],issues},paths};
  }
  const [a,b]=await Promise.all([period(current),period(prior)]);
  const get=(p:ReturnType<typeof pathCounts>,path:string)=>p?p.map.get(path)??(p.partial?null:{visitors:0,pageviews:0}):null;
  const rows=listings&&(a.paths||b.paths)?listings.map(l=>({...l,current:get(a.paths,'/market/listing/'+l.id),prior:get(b.paths,'/market/listing/'+l.id)})).sort((x,y)=>(y.current?.visitors??-1)-(x.current?.visitors??-1)||(y.current?.pageviews??-1)-(x.current?.pageviews??-1)||x.title.localeCompare(y.title)):null;
  return {current:a.metrics,prior:b.metrics,rows,partial:!!(a.paths?.partial||b.paths?.partial)};
}
