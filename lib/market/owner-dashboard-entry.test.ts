import {describe,it,expect,vi,beforeEach,afterEach} from 'vitest';
const state=vi.hoisted(()=>({tenant:'guild',id:'11111111-1111-1111-1111-111111111111',role:'admin',admin:vi.fn(),load:vi.fn(),traffic:vi.fn(),authError:null as unknown,roleError:null as unknown}));
vi.mock('server-only',()=>({}));
vi.mock('next/headers',()=>({headers:async()=>new Headers({'host':'www.wrestlingguild.com'})}));
vi.mock('next/navigation',()=>({redirect:(x:string)=>{throw Error('REDIRECT '+x)},notFound:()=>{throw Error('NOT_FOUND')}}));
vi.mock('@/config/tenants',()=>({getTenantByDomain:()=>({slug:state.tenant})}));
vi.mock('@/lib/supabase/server',()=>({createClient:async()=>({auth:{getUser:async()=>({data:{user:state.id?{id:state.id}:null},error:state.authError})},from:()=>({select:()=>({eq:()=>({single:async()=>({data:{role:state.role},error:state.roleError})})})})})}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>{state.admin();return {}},createAdminClientIfAvailable:()=>null}));
vi.mock('@/components/market/pulse',()=>({MarketPulse:()=>null}));
vi.mock('../../app/(admin)/admin/market/market-admin-client',()=>({MarketAdminClient:()=>null}));
vi.mock('@/lib/market/owner-dashboard-data',()=>({loadOwnerReport:(...args:unknown[])=>{state.load(...args);return null}}));
vi.mock('@/lib/market/owner-traffic',()=>({loadOwnerTraffic:(...args:unknown[])=>{state.traffic(...args);return undefined}}));
import Page from '../../app/(admin)/admin/market/page';
const owner='11111111-1111-1111-1111-111111111111';
const route=()=>Page({searchParams:Promise.resolve({view:'overview',period:'week'})});
describe('actual Market overview query entry',()=>{
 beforeEach(()=>{state.id=owner;state.role='admin';state.tenant='guild';state.authError=null;state.roleError=null;state.admin.mockClear();state.load.mockClear();state.traffic.mockClear();vi.stubEnv('GUILD_MARKET_OWNER_ID',owner)});
 afterEach(()=>vi.unstubAllEnvs());
 it.each(['guest','other admin','parent','tenant','auth failure','role failure','no config'])('denies %s before admin creation',async kind=>{
   if(kind==='guest')state.id='';if(kind==='other admin')state.id='22222222-2222-2222-2222-222222222222';
   if(kind==='parent')state.role='parent';if(kind==='tenant')state.tenant='other';if(kind==='auth failure')state.authError='err';if(kind==='role failure')state.roleError='err';if(kind==='no config')vi.stubEnv('GUILD_MARKET_OWNER_ID','');
   await expect(route()).rejects.toThrow();expect(state.admin).not.toHaveBeenCalled();expect(state.load).not.toHaveBeenCalled();expect(state.traffic).not.toHaveBeenCalled();
 });
 it('owner invokes existing admin client exactly once',async()=>{await route();expect(state.admin).toHaveBeenCalledTimes(1);expect(state.load).toHaveBeenCalledTimes(1);expect(state.traffic).toHaveBeenCalledTimes(1)});
});
