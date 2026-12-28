import type { SupabaseClient } from '@supabase/supabase-js';

// Private shoe chats never reuse public or transaction threads.
type Context = {
  id: string;
  thread_type: string;
  offer_id?: string | null;
  listing_id?: string | null;
  is_public?: boolean;
};

export function isListingDM(row: Context) {
  return (
    row.thread_type === 'listing_dm' && row.offer_id === null && !!row.listing_id && row.is_public === false
  );
}

const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const unavailable = () => new Error('Private messaging is unavailable for this pair.');

// Use the existing thread primary key to make repeated taps and simultaneous
// opens idempotent. The key is never used as proof of access.
export async function listingChatId(tenant: string, listing: string, members: string[]) {
  const input = JSON.stringify(['guild-listing-dm-v1', tenant, listing, ...members]);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const bytes = new Uint8Array(digest, 0, 16);
  bytes[6] = (bytes[6] & 15) | 0x80;
  bytes[8] = (bytes[8] & 63) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

async function listingOwner(db: SupabaseClient, tenant: string, listing: string) {
  if (!uuid.test(listing)) throw unavailable();
  const { data, error } = await db
    .from('market_listings')
    .select('seller_id, status, listing_type, accepts_offers')
    .eq('id', listing)
    .eq('tenant_slug', tenant)
    .maybeSingle();
  if (
    error ||
    !data?.seller_id ||
    data.status !== 'active' ||
    (['collection', 'vault'].includes(data.listing_type) && data.accepts_offers === false)
  )
    throw unavailable();
  return data.seller_id as string;
}

export async function chatMembers(db: SupabaseClient, buyer: string, seller: string) {
  if (!buyer || buyer === seller) throw unavailable();
  const ids = [buyer, seller];
  const { data: users, error } = await db.from('users').select('id, role').in('id', ids).limit(2);
  if (
    error ||
    !ids.every((id) =>
      users?.some((u) => u.id === id && ['parent', 'youth_wrestler', 'coach', 'admin'].includes(u.role)),
    )
  ) {
    throw unavailable();
  }
  const { data: blocks, error: blockError } = await db
    .from('guild_message_blocks')
    .select('blocker_id')
    .in('blocker_id', ids)
    .in('blocked_id', ids)
    .limit(1);
  if (blockError || !blocks || blocks.length) throw unavailable();
  return ids;
}

type ChatRow = Context & { id: string; tenant_slug: string; participant_ids: string[] };

export function matchesChat(row: ChatRow, id: string, tenant: string, listing: string, members: string[]) {
  return (
    isListingDM(row) &&
    row.id === id &&
    row.tenant_slug === tenant &&
    row.listing_id === listing &&
    row.participant_ids?.length === members.length &&
    members.every((member, i) => row.participant_ids[i] === member)
  );
}

export async function validListingDMIdentity(row: ChatRow, seller?: string | null) {
  const buyer = row.participant_ids?.[0];
  if (!seller || !buyer || buyer === seller || !row.listing_id || !isListingDM(row)) return false;
  const members = [buyer, seller];
  const id = await listingChatId(row.tenant_slug, row.listing_id, members);
  return matchesChat(row, id, row.tenant_slug, row.listing_id, members);
}

export async function openListingDM(
  db: SupabaseClient,
  tenant: string,
  actor: string,
  listing: string,
  question?: string,
) {
  listing = listing.toLowerCase();
  const seller = await listingOwner(db, tenant, listing);
  let buyer = actor;
  if (seller === actor) {
    // The seller can reply only to the author of a question on this exact listing.
    if (!question || !uuid.test(question)) throw unavailable();
    const { data: msg, error } = await db
      .from('guild_messages')
      .select('thread_id, sender_id')
      .eq('id', question)
      .maybeSingle();
    if (error || !msg?.sender_id) throw unavailable();
    const { data: source, error: sourceError } = await db
      .from('guild_threads')
      .select('id')
      .eq('tenant_slug', tenant)
      .eq('listing_id', listing)
      .eq('id', msg.thread_id)
      .eq('thread_type', 'listing_qa')
      .eq('is_public', true)
      .maybeSingle();
    if (sourceError || !source) throw unavailable();
    buyer = msg.sender_id;
  } else if (question) throw unavailable();

  const members = await chatMembers(db, buyer, seller);
  const id = await listingChatId(tenant, listing, members);
  const { error } = await db.from('guild_threads').insert({
    id,
    tenant_slug: tenant,
    thread_type: 'listing_dm',
    listing_id: listing,
    participant_ids: members,
    is_public: false,
    offer_id: null,
  });
  if (error && error.code !== '23505') throw unavailable();
  const { data, error: readError } = await db
    .from('guild_threads')
    .select('id, thread_type, tenant_slug, participant_ids, listing_id, offer_id, is_public')
    .eq('id', id)
    .eq('tenant_slug', tenant)
    .maybeSingle();
  if (readError || !data || !matchesChat(data, id, tenant, listing, members)) throw unavailable();
  return id;
}

export async function verifyListingDM(db: SupabaseClient, row: ChatRow, actor: string) {
  const listing = row.listing_id;
  if (!listing || !row.participant_ids?.includes(actor)) throw unavailable();
  const seller = await listingOwner(db, row.tenant_slug, listing);
  const members = await chatMembers(db, row.participant_ids[0], seller);
  const id = await listingChatId(row.tenant_slug, listing, members);
  if (!matchesChat(row, id, row.tenant_slug, listing, members)) throw unavailable();
}
