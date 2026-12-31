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

export type ConfirmedProposal = ReturnType<typeof proposalHistory>[number] & { offerId: string; threadId: string; ownerId: string };
/** Only project a confirmed persisted response for the exact seller and offer. */
export function confirmedProposal(record: unknown, offer: { id: string; thread: string | null; created: string; direction: string }, seller: string, requestId: string): ConfirmedProposal | null {
  if (!record || typeof record !== 'object' || offer.direction !== 'received' || !offer.thread) return null;
  const m = record as ProposalMessage;
  if (m.id !== requestId || m.thread_id !== offer.thread || m.sender_id !== seller || typeof m.body !== 'string' || typeof m.created_at !== 'string') return null;
  const p = proposalHistory([m],offer.thread,seller,'',offer.created)[0];
  return p ? {...p, offerId:offer.id, threadId:offer.thread, ownerId:seller} : null;
}
/** A stale router refresh must not hide a confirmed send. Authoritative history wins by ID, including buyer replies. */
export function reconcileProposals<T extends { id: string; thread: string|null; direction: string; proposals?: ReturnType<typeof proposalHistory>; proposalsUnavailable?: boolean }>(offers:T[], confirmed:ConfirmedProposal[], viewer:string):T[] {
  return offers.map(o => {
    const additions = confirmed.filter(p=>p.ownerId===viewer && p.offerId===o.id && p.threadId===o.thread && o.direction==='received' && !o.proposals?.some(existing=>existing.id===p.id));
    if (!additions.length) return o;
    return {...o, proposals:[...(o.proposals??[]),...additions.map(({id,price,sentAt,repliedAt})=>({id,price,sentAt,repliedAt}))].sort((a,b)=>Date.parse(b.sentAt)-Date.parse(a.sentAt)||b.id.localeCompare(a.id))};
  });
}
