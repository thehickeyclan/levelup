import { describe,it,expect } from 'vitest';
import { exactOfferThread,proposalHistory,type OfferThread,type ProposalMessage } from './proposal-history';
import { encodeCounterProposal } from '@/apps/mobile/lib/market-counter-proposal';
const thread: OfferThread={id:'t',offer_id:'o',listing_id:'l',tenant_slug:'guild',thread_type:'offer',is_public:false,participant_ids:['seller','buyer']};
const checked=(rows:OfferThread[])=>exactOfferThread(rows,'guild','o','l','buyer','seller');
const msg=(id:string,sender_id:string,body:string,minutes:number,thread_id='t'):ProposalMessage=>({id,thread_id,sender_id,body,created_at:new Date(Date.UTC(2026,11,31,12,minutes)).toISOString()});
describe('exact offer proposal history',()=>{
 it('rejects other offer/listing/tenant, wrong participants, public threads and ambiguous links',()=>{
  expect(checked([thread])).toEqual(thread);
  for(const patch of [{offer_id:'x'},{listing_id:'x'},{tenant_slug:'x'},{participant_ids:['seller','other']},{is_public:true},{thread_type:'listing_dm'}])
   expect(checked([{...thread,...patch}])).toBeNull();
  expect(checked([thread,{...thread,id:'duplicate'}])).toBeNull();
 });
 it('shows only persisted exact-thread seller proposals, newest first, genuine timestamp and buyer reply without interpreting acceptance',()=>{
  const rows=[msg('a','seller',encodeCounterProposal(15000,''),1),msg('b','buyer','Can you do less?',2),msg('c','seller',encodeCounterProposal(16000,'Thanks'),3),msg('d','seller','ordinary message',4),msg('e','buyer',encodeCounterProposal(16500,''),5),msg('f','seller',encodeCounterProposal(99900,''),6,'other'),msg('g','other',encodeCounterProposal(12300,''),7)];
  const expected=[{id:'c',price:'$160.00',sentAt:rows[2].created_at,repliedAt:rows[4].created_at},{id:'a',price:'$150.00',sentAt:rows[0].created_at,repliedAt:rows[1].created_at}];
  expect(proposalHistory(rows,'t','seller','buyer','2026-12-31T12:00:00Z')).toEqual(expected);
  expect(proposalHistory(rows.slice().reverse(),'t','seller','buyer','2026-12-31T12:00:00Z')).toEqual(expected);
  expect(proposalHistory(rows.slice(0,4),'t','seller','buyer','2026-12-31T12:00:00Z')[0].repliedAt).toBeNull();
  expect(proposalHistory(rows,'t','seller','buyer','2026-12-31T12:02:30Z')).toHaveLength(1);
 });
});
