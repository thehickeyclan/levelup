import { describe, expect, it, vi } from 'vitest';
import { badgeText, loadMarketNavCounts, unknownMarketCounts } from './nav-counts';
vi.mock('./offer-response-count', () => ({ loadOfferResponseCount: async () => 0 }));
import type { SupabaseClient } from '@supabase/supabase-js';
const owner = 'a', other = 'b';
const thread = (tenant_slug: string, participant_ids: string[], thread_type = 'listing_dm') => ({ tenant_slug, participant_ids, thread_type, is_public: false, offer_id: null, listing_id: 'shoe' });
const msg = (guild_threads: object, sender_id = other, read_by: string[] = []) => ({ guild_threads, sender_id, read_by });
const rows: Record<string, any[]> = {
  guild_messages: [msg(thread('guild',[owner,other])),msg(thread('guild',[owner,other])),msg(thread('guild',[owner,other]),owner),msg(thread('guild',[owner,other]),other,[owner]),msg(thread('other',[owner,other])),msg(thread('guild',[other]),'c'),msg(thread('guild',[owner,other],'session')),msg(thread('guild',[owner,other],'offer'))],
  market_listings: [{tenant_slug:'guild',seller_id:owner,status:'active'},{tenant_slug:'guild',seller_id:owner,status:'pending_sale'},{tenant_slug:'guild',seller_id:owner,status:'draft'},{tenant_slug:'guild',seller_id:owner,status:'sold'},{tenant_slug:'other',seller_id:owner,status:'active'},{tenant_slug:'guild',seller_id:other,status:'active'}],
  market_collector: [{tenant_slug:'guild',owner_id:owner,kind:'private'},{tenant_slug:'guild',owner_id:owner,kind:'want'},{tenant_slug:'other',owner_id:owner,kind:'private'}],
  market_listing_follows: [{follower_id:owner,market_listings:{tenant_slug:'guild',status:'active'}},{follower_id:owner,market_listings:{tenant_slug:'guild',status:'sold'}},{follower_id:owner,market_listings:{tenant_slug:'other',status:'active'}},{follower_id:other,market_listings:{tenant_slug:'guild',status:'active'}},{follower_id:owner,market_listings:{tenant_slug:'guild',status:'draft'}}],
};
function fixture(fail = '') {
  return { from: vi.fn((table: string) => {
    let selected = [...rows[table]];
    const get = (row: any,k: string) => k.split('.').reduce((v,x)=>v?.[x],row);
    const where = (key: string, op: (x: any)=>boolean) => { selected = selected.filter(r=>op(get(r,key))); return q; };
    const q = {
      select: (_: string, opts: unknown) => {expect(opts).toEqual({count:'exact',head:true});return q;},
      eq: (k: string,v: any)=>where(k,x=>x===v), neq: (k: string,v: any)=>where(k,x=>x!==v),
      contains: (k: string,v: any[])=>where(k,x=>v.every(i=>x.includes(i))),
      in: (k: string,v: any[])=>where(k,x=>v.includes(x)),
      filter: (k: string,op:string,v:string)=>{expect(op).toBe('not.cs');return where(k,x=>!x.includes(v.slice(1,-1)));},
      is: (k: string,v: any)=>where(k,x=>x===v),not: (k: string,_: string,v: any)=>where(k,x=>x!==v),
      then: (resolve: (v:any)=>void)=>resolve({count:table===fail?null:selected.length,error:table===fail?Error('unavailable'):null}),
    };return q;
  }) } as unknown as SupabaseClient;
}
describe('Market navigation counts',()=>{
  it('counts individual unread messages, scoped current Vault entries and saved listings',async()=>{const db=fixture();expect(await loadMarketNavCounts(db,db,'guild',owner,'parent')).toEqual({offers:0,inbox:3,vault:3,saved:2});});
  it('counts only coach-visible market DM types',async()=>{const db=fixture();expect((await loadMarketNavCounts(db,db,'guild',owner,'coach')).inbox).toBe(2);});
  it('switches account and tenant with no leakage',async()=>{const db=fixture();expect(await loadMarketNavCounts(db,db,'guild',other,'parent')).toEqual({offers:0,inbox:2,vault:1,saved:1});expect(await loadMarketNavCounts(db,db,'other',owner,'parent')).toEqual({offers:0,inbox:1,vault:2,saved:1});});
  it('distinguishes genuine zero from unavailable, including missing private Vault',async()=>{const db=fixture();expect(await loadMarketNavCounts(db,db,'guild','nobody','parent')).toEqual({offers:0,inbox:0,vault:0,saved:0});const bad=fixture('market_collector');expect(await loadMarketNavCounts(db,bad,'guild',owner,'parent')).toEqual({offers:0,inbox:3,vault:null,saved:2});expect(badgeText(0)).toBe('0');expect(badgeText(unknownMarketCounts.inbox)).toBe('—');});
});
