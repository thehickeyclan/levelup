import { readCounterProposal } from '@/apps/mobile/lib/market-counter-proposal';
export type OfferThread = { id: string; offer_id: string; listing_id: string; participant_ids: string[]; tenant_slug: string; is_public: boolean; thread_type: string };
export type ProposalMessage = { id: string; thread_id: string; sender_id: string; body: string; created_at: string };
export function exactOfferThread(threads: OfferThread[], tenant: string, offerId: string, listingId: string, buyer: string, seller: string) {
  // Never pick one arbitrary thread if multiple records claim the offer.
  const matching = threads.filter(t => t.offer_id === offerId);
  if (matching.length !== 1) return null;
  const t = matching[0];
  return t.tenant_slug === tenant && t.listing_id === listingId && t.thread_type === 'offer' && t.is_public === false &&
    buyer !== seller && Array.isArray(t.participant_ids) && t.participant_ids.length === 2 &&
    t.participant_ids.includes(buyer) && t.participant_ids.includes(seller) ? t : null;
}
export function proposalHistory(messages: ProposalMessage[], threadId: string, seller: string, buyer: string, created: string) {
  const from = Date.parse(created);
  if (!Number.isFinite(from) || seller === buyer) return [];
  const valid = messages.filter(m => m.thread_id === threadId && Date.parse(m.created_at) >= from &&
    (m.sender_id === seller || m.sender_id === buyer));
  const ordered = valid.slice().sort((a,b) => Date.parse(a.created_at)-Date.parse(b.created_at) || a.id.localeCompare(b.id));
  const proposals = ordered.flatMap(m => {
    const p = m.sender_id === seller ? readCounterProposal(m.body) : null;
    return p ? [{id: m.id, price: p.price, sentAt: m.created_at, repliedAt: null as string|null}] : [];
  });
  for (let i=0;i<proposals.length;i++) {
    const sent = Date.parse(proposals[i].sentAt);
    const next = proposals[i+1] ? Date.parse(proposals[i+1].sentAt) : Infinity;
    // A buyer MESSAGE is evidence of a reply, never evidence of accepting/declining a price.
    proposals[i].repliedAt = ordered.find(m=>m.sender_id===buyer && Date.parse(m.created_at)>sent && Date.parse(m.created_at)<next)?.created_at ?? null;
  }
  return proposals.reverse();
}
