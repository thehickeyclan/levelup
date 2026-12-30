import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
vi.mock('server-only',()=>({}));
import {loadOwnerTraffic,trafficWindows} from './owner-traffic';
import {windows} from './owner-dashboard';
const id='11111111-1111-1111-1111-111111111111',path='/market/listing/'+id;
const second='22222222-2222-2222-2222-222222222222';
const w=windows(new Date('2026-12-30T18:42:00Z'),'day');
const inventory=[{id,title:'ASICS Example',size:'10'},{id:second,title:'Adidas Example'}];
const fake=vi.fn();
const res=(data:unknown)=>new Response(JSON.stringify({data}),{status:200});
describe('owner Vercel traffic, isolated provider fixtures',()=>{
 beforeEach(()=>{vi.stubEnv('VERCEL_ACCESS_TOKEN','test-placeholder');vi.stubEnv('VERCEL_TOKEN','');vi.stubGlobal('fetch',fake);fake.mockReset();});
 afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals()});
 it('queries fixed project with country, production and route filters; never sums overlapping uniques',async()=>{
   fake.mockImplementation(async(url:string,opts:RequestInit)=>{
     const u=new URL(url);expect(u.host).toBe('api.vercel.com');expect(u.searchParams.get('projectId')).toMatch(/^prj_/);expect(u.searchParams.get('teamId')).toMatch(/^team_/);
     expect(opts.cache).toBe('no-store');expect(opts.method).toBe('GET');expect(u.searchParams.get('filter')).toContain("country eq 'US'");
     expect(u.searchParams.get('until')).toMatch(/:59:59\.999Z$/);
     if(u.pathname.endsWith('/aggregate')){expect(u.searchParams.get('by')).toBe('requestPath');expect(u.searchParams.get('filter')).toContain("route eq '/market/listing/[id]'");return res([{requestPath:path,visitors:5,pageviews:9},{requestPath:'/market/listing/unrelated',visitors:5,pageviews:7}]);}
     const filter=u.searchParams.get('filter')!;
     if(filter.includes("route eq"))return res({visitors:6,pageviews:16});
     if(filter.includes('startswith'))return res({visitors:10,pageviews:20});
     return res({visitors:12,pageviews:30});
   });
   const r=await loadOwnerTraffic(w,inventory);expect(fake).toHaveBeenCalledTimes(8);expect(r.current.site).toEqual({visitors:12,pageviews:30});
   expect(r.current.detail?.visitors).toBe(6);expect(r.rows).toHaveLength(2);expect(r.rows?.[0].current?.visitors).toBe(5);expect(r.rows?.[1].current).toEqual({visitors:0,pageviews:0});
   expect(JSON.stringify(r)).not.toContain('unrelated');
 });
 it('marks unknown rows when Others, does not substitute zero, handles provider errors',async()=>{
   fake.mockImplementation(async(url:string)=>url.includes('/aggregate')?res([{requestPath:path,visitors:3,pageviews:4},{requestPath:'Others',visitors:20,pageviews:40}]):new Response('',{status:503}));
   const r=await loadOwnerTraffic(w,inventory);expect(r.partial).toBe(true);expect(r.current.site).toBeNull();expect(r.current.issues).toContain('Site: Vercel HTTP 503');expect(r.rows?.[1].current).toBeNull();
 });
 it('uses production default, retries a rejected aggregate limit and rejects contradictory totals',async()=>{
   fake.mockImplementation(async(url:string)=>{
     const u=new URL(url),filter=u.searchParams.get('filter')!;
     expect(filter).not.toContain('environment');
     if(u.pathname.endsWith('/aggregate'))return u.searchParams.get('limit')==='100'?new Response('',{status:400}):res([{requestPath:path,visitors:2,pageviews:3}]);
     return res({visitors:0,pageviews:0});
   });
   const r=await loadOwnerTraffic(w,inventory);expect(r.current.detail).toBeNull();expect(r.rows).toBeNull();expect(r.current.issues).toContain('Listing totals and path breakdown disagree');
 });
 it('rejects null, strings, malformed or missing counts; missing credential never fetches',async()=>{
   fake.mockImplementation(async()=>res({visitors:null,pageviews:0}));expect((await loadOwnerTraffic(w,inventory)).current.site).toBeNull();
   fake.mockClear();vi.stubEnv('VERCEL_ACCESS_TOKEN','');expect((await loadOwnerTraffic(w,inventory)).rows).toBeNull();expect(fake).not.toHaveBeenCalled();
 });
 it('valid zero, no completed hour, and Eastern DST calendar bounds',async()=>{
   fake.mockImplementation(async(url:string)=>url.includes('/aggregate')?res([]):res({visitors:0,pageviews:0}));
   const z=await loadOwnerTraffic(w,inventory);expect(z.current.site?.visitors).toBe(0);
   fake.mockClear();await loadOwnerTraffic(windows(new Date('2026-12-30T05:10:00Z'),'day'),inventory);expect(fake).not.toHaveBeenCalled();
   const spring=trafficWindows(windows(new Date('2026-03-08T16:19:00Z'),'day'));
   expect(new Date(spring.current.start).toISOString()).toBe('2026-03-08T05:00:00.000Z');
   expect(spring.current.end-spring.current.start).toBe(spring.prior.end-spring.prior.start);
   const fall=trafficWindows(windows(new Date('2026-11-01T17:19:00Z'),'week'));
   expect(new Date(fall.current.start).toISOString()).toBe('2026-10-26T04:00:00.000Z');
   expect(fall.current.end-fall.current.start).toBe(fall.prior.end-fall.prior.start);
 });
});
