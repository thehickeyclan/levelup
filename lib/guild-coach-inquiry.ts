import type { SupabaseClient } from '@supabase/supabase-js';
import {
  loadThreadMessages,
  type GuildMessageRow,
} from '@/lib/guild-messaging';

function isSchemaColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = error.message ?? '';
  return error.code === 'PGRST204' || msg.includes('inquiry_parent_id') || msg.includes('inquiry_coach_id');
}

// A guardian is also a participant in a child's thread. Membership alone
// cannot identify the intended conversation.
async function findCoachInquiry(
  supabase: SupabaseClient,
  parentId: string,
  coachUserId: string,
  tenantSlug: string
) {
  const inquiries = () => supabase.from('guild_threads');
  const { data: pair, error } = await inquiries()
    .select('id, participant_ids, is_public')
    .eq('tenant_slug', tenantSlug)
    .eq('thread_type', 'coach_inquiry')
    .eq('inquiry_parent_id', parentId)
    .eq('inquiry_coach_id', coachUserId)
    .maybeSingle();
  if (pair) return { ...pair, legacy: false };
  if (error && !isSchemaColumnError(error)) throw new Error(error.message);

  // Only reuse a legacy DM if it has no recorded pair and exactly two members.
  let legacy = inquiries()
    .select('id, participant_ids, is_public')
    .eq('tenant_slug', tenantSlug)
    .eq('thread_type', 'coach_inquiry')
    .contains('participant_ids', [parentId, coachUserId])
    .containedBy('participant_ids', [parentId, coachUserId]);
  if (!error) legacy = legacy.is('inquiry_parent_id', null).is('inquiry_coach_id', null);
  const { data, error: lookupError } = await legacy.limit(2).maybeSingle();
  if (lookupError) throw new Error(lookupError.message);
  return data ? { ...data, legacy: true } : null;
}

export async function ensureCoachInquiryThread(
  supabase: SupabaseClient,
  tenantSlug: string,
  parentId: string,
  coachUserId: string
): Promise<string> {
  const participantIds = new Set([parentId, coachUserId]);
  const { data: recipientUser, error: recipientError } = await supabase
    .from('users')
    .select('role')
    .eq('id', parentId)
    .maybeSingle();

  if (recipientError || !recipientUser) throw new Error('Could not verify conversation members');

  // Coach-to-youth conversations always include every linked guardian account.
  if (recipientUser?.role === 'youth_wrestler') {
    const [{ data: youth, error: youthError }, { data: guardianLinks, error: linksError }] = await Promise.all([
      supabase.from('youth_wrestlers').select('parent_id').eq('id', parentId).maybeSingle(),
      supabase
        .from('youth_wrestler_parents')
        .select('parent_id')
        .eq('youth_wrestler_id', parentId),
    ]);
    if (youthError || linksError) throw new Error('Could not verify family members');
    if (youth?.parent_id) participantIds.add(youth.parent_id as string);
    for (const link of guardianLinks ?? []) {
      if (link.parent_id) participantIds.add(link.parent_id as string);
    }
  }

  const existing = await findCoachInquiry(supabase, parentId, coachUserId, tenantSlug);
  if (existing) {
    const members = new Set<string>(existing.participant_ids ?? []);
    if (existing.is_public !== false || !members.has(parentId) || !members.has(coachUserId) ||
        [...members].some(id => !participantIds.has(id)) ||
        (existing.legacy && members.size !== participantIds.size)) {
      throw new Error('Could not confirm the conversation members');
    }
    if (members.size !== participantIds.size) {
      const { error: updateError } = await supabase.from('guild_threads')
        .update({ participant_ids: [...participantIds] })
        .eq('id', existing.id)
        .eq('tenant_slug', tenantSlug)
        .select('id').single();
      if (updateError) throw new Error('Could not confirm the conversation members');
    }
    return existing.id as string;
  }

  const participants = [...participantIds];
  const baseInsert = {
    thread_type: 'coach_inquiry' as const,
    tenant_slug: tenantSlug,
    participant_ids: participants,
    is_public: false,
    listing_id: null,
    offer_id: null,
    trade_id: null,
    order_id: null,
    session_id: null,
  };

  let { data: created, error } = await supabase
    .from('guild_threads')
    .insert({
      ...baseInsert,
      inquiry_parent_id: parentId,
      inquiry_coach_id: coachUserId,
    })
    .select('id')
    .single();

  if (isSchemaColumnError(error) && participants.length === 2) {
    ({ data: created, error } = await supabase
      .from('guild_threads')
      .insert(baseInsert)
      .select('id')
      .single());
  }

  if (error || !created) {
    throw new Error(error?.message || 'Could not create coach inquiry thread');
  }
  return created.id as string;
}

/** Copy legacy coach_inquiries rows into guild_messages once per thread. */
export async function migrateLegacyCoachInquiriesToGuild(
  admin: SupabaseClient,
  threadId: string,
  parentId: string,
  coachUserId: string
): Promise<void> {
  const { count } = await admin
    .from('guild_messages')
    .select('id', { count: 'exact', head: true })
    .eq('thread_id', threadId);
  if ((count ?? 0) > 0) return;

  const { data: legacy } = await admin
    .from('coach_inquiries')
    .select('sender_id, body, created_at')
    .eq('parent_id', parentId)
    .eq('athlete_id', coachUserId)
    .order('created_at', { ascending: true });

  if (!legacy?.length) return;

  for (const row of legacy) {
    await admin.from('guild_messages').insert({
      thread_id: threadId,
      sender_id: row.sender_id,
      body: row.body,
      read_by: [row.sender_id as string],
      created_at: row.created_at,
    });
  }
}

/**
 * Make legacy DMs visible in the unified inbox before it is queried.
 * This is idempotent and allows the old coach_inquiries UI/API to stay retired
 * without hiding conversations that have not previously been opened.
 */
export async function migrateLegacyCoachInquiriesForUser(
  admin: SupabaseClient,
  tenantSlug: string,
  userId: string
): Promise<void> {
  const { data: legacy, error } = await admin
    .from('coach_inquiries')
    .select('parent_id, athlete_id')
    .or(`parent_id.eq.${userId},athlete_id.eq.${userId}`);

  // The legacy table may not exist on newer clean installations.
  if (error || !legacy?.length) return;

  const pairs = new Map<string, { parentId: string; coachId: string }>();
  for (const row of legacy) {
    const parentId = row.parent_id as string;
    const coachId = row.athlete_id as string;
    if (parentId && coachId) pairs.set(`${parentId}:${coachId}`, { parentId, coachId });
  }

  for (const { parentId, coachId } of pairs.values()) {
    // An ambiguous legacy pair must neither receive a copy nor block the rest of the inbox.
    try {
      const threadId = await ensureCoachInquiryThread(admin, tenantSlug, parentId, coachId);
      await migrateLegacyCoachInquiriesToGuild(admin, threadId, parentId, coachId);
    } catch {
      console.warn('Skipped unverified legacy conversation');
    }
  }
}

export async function loadCoachInquiryMessages(
  supabase: SupabaseClient,
  admin: SupabaseClient,
  tenantSlug: string,
  parentId: string,
  coachUserId: string
): Promise<{ threadId: string; messages: GuildMessageRow[] }> {
  const threadId = await ensureCoachInquiryThread(supabase, tenantSlug, parentId, coachUserId);
  await migrateLegacyCoachInquiriesToGuild(admin, threadId, parentId, coachUserId);
  const messages = await loadThreadMessages(supabase, threadId, { nameClient: admin });
  return { threadId, messages };
}
