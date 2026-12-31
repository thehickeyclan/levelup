import {NEW_SALE_FEE_VERSION,NEW_SALE_MINIMUM_CENTS} from '@/apps/mobile/lib/market-fees';
import {offerFeeVersion} from '@/apps/mobile/lib/separate-shipping';
import { proposalKey } from '@/lib/market/proposal-key';
import { activeNegotiation, quoteRequired } from '@/apps/mobile/lib/separate-shipping';
import type { SupabaseClient } from '@supabase/supabase-js';
import { encodeCounterProposal, proposalDeliveryCopy } from '@/apps/mobile/lib/market-counter-proposal';
import { verifyListingDM } from '@/lib/market/listing-dm';
import { createNotification } from '@/lib/notifications';
import { formatSellerDisplayName, sellerFallbackDisplayName } from '@/lib/market/seller';
import { normalizePhone, sendSms } from '@/lib/twilio';
import { MESSAGES_HOME_PATH } from '@/lib/in-app-messaging';
import { parseNotificationPreferences } from '@/lib/notification-preferences';

export type GuildMessageDeliveryChannel = 'in_app' | 'sms';

export type GuildThreadType =
  | 'listing_dm'
  | 'listing_qa'
  | 'offer'
  | 'trade'
  | 'order'
  | 'dispute'
  | 'session'
  | 'coach_inquiry'
  | 'session_change'
  | 'group_session';

export type GuildMessageRow = {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  read_by: string[];
  created_at: string;
  sender_name?: string;
  sender_photo_url?: string | null;
};

export const COACHING_THREAD_TYPES = new Set<GuildThreadType>([
  'session',
  'coach_inquiry',
  'session_change',
  'group_session',
]);

export const MARKET_THREAD_TYPES = new Set<GuildThreadType>([
  'listing_dm',
  'listing_qa',
  'offer',
  'trade',
  'order',
  'dispute',
]);

async function isEitherUserBlocked(
  admin: SupabaseClient,
  firstUserId: string,
  secondUserId: string
): Promise<boolean> {
  const [{ data: first }, { data: second }] = await Promise.all([
    admin
      .from('guild_message_blocks')
      .select('blocker_id')
      .eq('blocker_id', firstUserId)
      .eq('blocked_id', secondUserId)
      .maybeSingle(),
    admin
      .from('guild_message_blocks')
      .select('blocker_id')
      .eq('blocker_id', secondUserId)
      .eq('blocked_id', firstUserId)
      .maybeSingle(),
  ]);
  return Boolean(first || second);
}

async function resolveSenderProfiles(
  nameLookup: SupabaseClient,
  senderIds: string[]
): Promise<Map<string, { name: string; photo_url: string | null }>> {
  const map = new Map<string, { name: string; photo_url: string | null }>();
  if (!senderIds.length) return map;

  const [{ data: users }, { data: athletes }] = await Promise.all([
    nameLookup.from('users').select('id, first_name, last_name').in('id', senderIds),
    nameLookup.from('athletes').select('id, first_name, last_name, photo_url').in('id', senderIds),
  ]);

  const athleteById = new Map((athletes ?? []).map((a) => [a.id as string, a]));

  for (const u of users ?? []) {
    const id = u.id as string;
    const athlete = athleteById.get(id);
    const name =
      athlete
        ? formatSellerDisplayName(athlete.first_name as string, athlete.last_name as string)
        : formatSellerDisplayName(u.first_name as string, u.last_name as string);
    map.set(id, {
      name: name || 'Member',
      photo_url: (athlete?.photo_url as string | null) ?? null,
    });
  }

  for (const a of athletes ?? []) {
    const id = a.id as string;
    if (map.has(id)) continue;
    map.set(id, {
      name:
        formatSellerDisplayName(a.first_name as string, a.last_name as string) || 'Coach',
      photo_url: (a.photo_url as string | null) ?? null,
    });
  }

  return map;
}

type FindOrCreateParams = {
  threadType: Exclude<GuildThreadType, 'listing_dm'>;
  tenantSlug: string;
  participantIds: string[];
  isPublic?: boolean;
  listingId?: string;
  offerId?: string;
  tradeId?: string;
  orderId?: string;
  sessionId?: string;
  inquiryParentId?: string;
  inquiryCoachId?: string;
};

function uniqueParticipants(ids: string[]): string[] {
  return [...new Set(ids.filter(Boolean))];
}

export async function findOrCreateThread(
  supabase: SupabaseClient,
  params: FindOrCreateParams
): Promise<string> {
  const participants = uniqueParticipants(params.participantIds);
  let query = supabase
    .from('guild_threads')
    .select('id, participant_ids')
    .eq('thread_type', params.threadType);

  if (params.threadType === 'coach_inquiry') {
    if (!params.inquiryParentId || !params.inquiryCoachId) {
      throw new Error('Coach inquiry requires parent and coach ids');
    }
    const { ensureCoachInquiryThread } = await import('@/lib/guild-coach-inquiry');
    return ensureCoachInquiryThread(
      supabase,
      params.tenantSlug,
      params.inquiryParentId,
      params.inquiryCoachId
    );
  } else if (params.offerId) query = query.eq('offer_id', params.offerId).eq('tenant_slug',params.tenantSlug).eq('is_public',false);
  else if (params.tradeId) query = query.eq('trade_id', params.tradeId);
  else if (params.orderId) query = query.eq('order_id', params.orderId);
  else if (params.sessionId) query = query.eq('session_id', params.sessionId);
  else if (params.listingId) query = query.eq('listing_id', params.listingId);
  else throw new Error('Thread context id required');

  if (params.threadType === 'listing_qa') {
    if (!params.isPublic || !params.listingId) throw new Error('Public listing required');
    query = query.eq('tenant_slug', params.tenantSlug).eq('is_public', true);
  }
  const { data: existingRows, error: existingError } = await query.limit(params.threadType==='offer'?2:1);
  if (params.threadType==='offer' && (existingRows?.length??0)>1) throw Error('Ambiguous private offer thread');
  if (existingError) throw new Error(existingError.message);
  const existing = existingRows?.[0];
  if (existing?.id) {
    if (params.threadType === 'offer' && (existing.participant_ids.length !== participants.length || !participants.every(id => existing.participant_ids.includes(id)))) throw Error('Forbidden');
    const merged = uniqueParticipants([
      ...((existing.participant_ids as string[]) ?? []),
      ...participants,
    ]);
    if (merged.length !== ((existing.participant_ids as string[]) ?? []).length) {
      let update = supabase.from('guild_threads').update({ participant_ids: merged }).eq('id', existing.id);
      if (params.threadType === 'listing_qa') update = update.eq('tenant_slug', params.tenantSlug).eq('is_public', true);
      await update;
    }
    return existing.id as string;
  }

  const threadKey = params.threadType==='offer' && params.offerId ? proposalKey('thread',params.tenantSlug,params.offerId) : undefined;
  const { data: created, error } = await supabase
    .from('guild_threads')
    .insert({
      ...(threadKey?{id:threadKey}:{}),
      thread_type: params.threadType,
      tenant_slug: params.tenantSlug,
      participant_ids: participants,
      is_public: params.isPublic ?? false,
      listing_id: params.listingId ?? null,
      offer_id: params.offerId ?? null,
      trade_id: params.tradeId ?? null,
      order_id: params.orderId ?? null,
      session_id: params.sessionId ?? null,
      inquiry_parent_id: params.inquiryParentId ?? null,
      inquiry_coach_id: params.inquiryCoachId ?? null,
    })
    .select('id')
    .single();

  if (error?.code==='23505' && threadKey) {
    const retry=await supabase.from('guild_threads').select('id,participant_ids').eq('id',threadKey).eq('tenant_slug',params.tenantSlug).eq('thread_type','offer').eq('offer_id',params.offerId!).eq('listing_id',params.listingId!).eq('is_public',false).maybeSingle();
    const found=retry.data;
    if (!retry.error && found && Array.isArray(found.participant_ids) && found.participant_ids.length===participants.length && participants.every(i=>found.participant_ids.includes(i))) return found.id;
    throw Error('Could not verify private offer thread');
  }
  if (error || !created) throw new Error(error?.message || 'Could not create thread');
  return created.id as string;
}

export async function findThreadIdByContext(
  supabase: SupabaseClient,
  threadType: GuildThreadType,
  context: {
    listingId?: string;
    tenantSlug?: string;
    offerId?: string;
    tradeId?: string;
    orderId?: string;
    sessionId?: string;
  }
): Promise<string | null> {
  let query = supabase.from('guild_threads').select('id').eq('thread_type', threadType);
  if (context.offerId) query = query.eq('offer_id', context.offerId);
  else if (context.tradeId) query = query.eq('trade_id', context.tradeId);
  else if (context.orderId) query = query.eq('order_id', context.orderId);
  else if (context.sessionId) query = query.eq('session_id', context.sessionId);
  else if (context.listingId) query = query.eq('listing_id', context.listingId);
  else return null;

  if (threadType === 'listing_qa') {
    if (!context.tenantSlug || !context.listingId) return null;
    query = query.eq('tenant_slug', context.tenantSlug).eq('is_public', true);
  }
  const { data } = await query.maybeSingle();
  return (data?.id as string) ?? null;
}

export async function markThreadRead(
  supabase: SupabaseClient,
  threadId: string
): Promise<void> {
  await supabase.rpc('mark_thread_read', {
    p_thread_id: threadId,
  });
}

export async function getUnreadCount(
  supabase: SupabaseClient,
  userId: string
): Promise<number> {
  const { data: threads } = await supabase
    .from('guild_threads')
    .select('id')
    .contains('participant_ids', [userId]);

  const threadIds = (threads ?? []).map((t) => t.id as string);
  if (!threadIds.length) return 0;

  const { count, error } = await supabase
    .from('guild_messages')
    .select('id', { count: 'exact', head: true })
    .in('thread_id', threadIds)
    .neq('sender_id', userId)
    .filter('read_by', 'not.cs', `{${userId}}`);

  if (error) return 0;
  return count ?? 0;
}

export async function getThreadUnreadCount(
  supabase: SupabaseClient,
  threadId: string,
  userId: string
): Promise<number> {
  const { count, error } = await supabase
    .from('guild_messages')
    .select('id', { count: 'exact', head: true })
    .eq('thread_id', threadId)
    .neq('sender_id', userId)
    .filter('read_by', 'not.cs', `{${userId}}`);

  if (error) return 0;
  return count ?? 0;
}

export async function loadThreadMessages(
  supabase: SupabaseClient,
  threadId: string,
  options?: { nameClient?: SupabaseClient; marketIdentity?: boolean }
): Promise<GuildMessageRow[]> {
  const { data: rows } = await supabase
    .from('guild_messages')
    .select('id, thread_id, sender_id, body, read_by, created_at')
    .eq('thread_id', threadId)
    .order('created_at', { ascending: true });

  const messages = rows ?? [];
  const senderIds = [...new Set(messages.map((m) => m.sender_id as string))];
  // Market conversations use the same public identity as storefronts. Never look up
  // family names or athlete portraits for these messages.
  const profileMap = options?.marketIdentity
    ? new Map(senderIds.map((id) => [id, { name: sellerFallbackDisplayName(id), photo_url: null }]))
    : await resolveSenderProfiles(options?.nameClient ?? supabase, senderIds);

  return messages.map((m) => {
    const senderId = m.sender_id as string;
    const profile = profileMap.get(senderId);
    return {
      id: m.id as string,
      thread_id: m.thread_id as string,
      sender_id: senderId,
      body: m.body as string,
      read_by: (m.read_by as string[]) ?? [],
      created_at: m.created_at as string,
      sender_name: profile?.name ?? 'Member',
      sender_photo_url: profile?.photo_url ?? null,
    };
  });
}

function notificationTypeForThread(threadType: GuildThreadType): string {
  switch (threadType) {
    case 'listing_qa':
      return 'market_listing_question';
    case 'offer':
      return 'market_offer_reply';
    case 'trade':
      return 'market_trade_message';
    case 'order':
      return 'market_order_message';
    case 'dispute':
      return 'market_dispute_message';
    case 'session':
      return 'session_message';
    case 'coach_inquiry':
      return 'coach_inquiry_message';
    case 'group_session':
      return 'session_message';
    default:
      return 'guild_new_message';
  }
}

export async function notifyGuildMessageRecipients(
  admin: SupabaseClient,
  opts: {
    threadId: string;
    threadType: GuildThreadType;
    senderId: string;
    body: string;
    participantIds: string[];
    link?: string;
    listingTitle?: string;
    deliveryChannel?: GuildMessageDeliveryChannel;
  }
): Promise<number> {
  const recipients = opts.participantIds.filter((id) => id !== opts.senderId);
  if (!recipients.length) return 0;

  const preview = opts.body.length > 80 ? `${opts.body.slice(0, 77)}...` : opts.body;
  const notifType = notificationTypeForThread(opts.threadType);

  let smsRecipients = 0;
  for (const userId of recipients) {
    if (await isEitherUserBlocked(admin, opts.senderId, userId)) continue;
    const { data: userRow, error: preferencesError } = await admin
      .from('users')
      .select('phone, first_name, notification_preferences')
      .eq('id', userId)
      .maybeSingle();
    const preferences = parseNotificationPreferences(userRow?.notification_preferences);

    await createNotification(admin, {
      user_id: userId,
      type: notifType,
      title: opts.listingTitle ? `New message · ${opts.listingTitle}` : 'New message',
      body: preview,
      data: {
        thread_id: opts.threadId,
        link: opts.link ?? `${MESSAGES_HOME_PATH}?thread=${opts.threadId}`,
        delivery_channel: opts.deliveryChannel ?? 'in_app',
      },
      skipPush: opts.deliveryChannel === 'sms' || !preferences.messaging_push ||
        (opts.threadType === 'listing_dm' && (!!preferencesError || !userRow)),
    });

    if (opts.deliveryChannel === 'sms') {
      const phone = normalizePhone(userRow?.phone as string | null | undefined);
      if (phone && preferences.messaging_sms && !preferences.sms_opted_out) {
        const sent = await sendSms(phone, `New Guild message: ${preview}. Reply in The Guild app.`, {
          admin,
          messageType: notifType,
          recipientId: userId,
          recipientLabel: userRow?.first_name as string | undefined,
        });
        if (sent) smsRecipients += 1;
      }
    }
  }
  return smsRecipients;
}

export async function sendGuildMessage(
  supabase: SupabaseClient,
  admin: SupabaseClient,
  opts: {
    threadId: string;
    tenantSlug?: string;
    senderId: string;
    body: string;
    link?: string;
    listingTitle?: string;
    deliveryChannel?: GuildMessageDeliveryChannel;
    counterProposal?: { offerId: string; requestId: string; amountCents: unknown; note: unknown };
  }
): Promise<GuildMessageRow & { delivery_channel: GuildMessageDeliveryChannel; sms_recipients: number }> {
  const proposal = opts.counterProposal;
  let trimmed = proposal ? encodeCounterProposal(proposal.amountCents, proposal.note) : opts.body.trim();
  if (!trimmed || trimmed.length > 1000) {
    throw new Error('Message must be 1–1000 characters');
  }

  const { data: thread } = await supabase
    .from('guild_threads')
    .select('id, tenant_slug, thread_type, participant_ids, is_public, listing_id, offer_id')
    .eq('id', opts.threadId)
    .maybeSingle();

  if (!thread) throw new Error('Thread not found');

  const participants = (thread.participant_ids as string[]) ?? [];
  const isPublic = Boolean(thread.is_public);
  if (!isPublic && !participants.includes(opts.senderId)) {
    throw new Error('Forbidden');
  }

  // Only the actual seller of a pending cash offer can create this private proposal.
  // It never modifies market_offers, reserves inventory, or authorizes payment.
  if (proposal) {
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    if (thread.tenant_slug !== opts.tenantSlug || thread.thread_type !== 'offer' || isPublic ||
        thread.offer_id !== proposal.offerId || participants.length !== 2 ||
        !uuid.test(proposal.requestId) || !uuid.test(proposal.offerId) ||
        opts.deliveryChannel !== 'in_app' || opts.link) throw Error('Forbidden');
    const { data: offer, error } = await admin.from('market_offers')
      .select('id,buyer_id,listing_id,status,message,expires_at,offer_type,market_listings!listing_id!inner(id,tenant_slug,seller_id,status)')
      .eq('tenant_slug', opts.tenantSlug!).eq('market_listings.tenant_slug', opts.tenantSlug!)
      .eq('id', proposal.offerId).maybeSingle();
    const listing = Array.isArray(offer?.market_listings) ? offer.market_listings[0] : offer?.market_listings;
    if (error || !offer || !listing || listing.tenant_slug !== opts.tenantSlug ||
        listing.id !== offer.listing_id || thread.listing_id !== offer.listing_id ||
        listing.seller_id !== opts.senderId || offer.buyer_id === opts.senderId ||
        !participants.includes(offer.buyer_id) || (offer.offer_type !== 'cash' && !(offer.offer_type==='cash_and_trade' && quoteRequired(offer.status,offer.message))))
      throw Error('Forbidden');
    if (offer.offer_type==='cash_and_trade') trimmed=encodeCounterProposal(proposal.amountCents,proposal.note,true);
    const checks = await Promise.all([
      admin.from('guild_message_blocks').select('blocker_id').eq('blocker_id',opts.senderId).eq('blocked_id',offer.buyer_id).maybeSingle(),
      admin.from('guild_message_blocks').select('blocker_id').eq('blocker_id',offer.buyer_id).eq('blocked_id',opts.senderId).maybeSingle(),
    ]);
    if (checks.some(x => x.error || x.data)) throw Error('Messaging is unavailable for this conversation');
    const old = await supabase.from('guild_messages').select('id,thread_id,sender_id,body,read_by,created_at')
      .eq('id',proposal.requestId).eq('thread_id',opts.threadId).eq('sender_id',opts.senderId).maybeSingle();
    if (old.error) throw Error('Could not verify previous proposal.');
    if (old.data) {
      if (old.data.body !== trimmed) throw Error('Proposal changed. Start a new proposal.');
      return { ...old.data, delivery_channel:'in_app',sms_recipients:0 } as GuildMessageRow & {delivery_channel: 'in_app';sms_recipients:number};
    }
    if (offerFeeVersion(offer.status,offer.message,offer.offer_type)===NEW_SALE_FEE_VERSION && Number(proposal.amountCents)<NEW_SALE_MINIMUM_CENTS) throw Error('Enter a valid item price.');
    if (listing.status !== 'active' || !activeNegotiation(offer.status,offer.message) || !(Date.parse(offer.expires_at)>Date.now()))
      throw Error('This offer is no longer available.');
  }

  const dm = thread.thread_type === 'listing_dm';
  if (dm) {
    if (thread.tenant_slug !== opts.tenantSlug || opts.deliveryChannel === 'sms' || opts.link) throw new Error('Forbidden');
    await verifyListingDM(admin, thread, opts.senderId);
  }

  if (thread.thread_type === 'coach_inquiry') {
    for (const participantId of participants) {
      if (participantId !== opts.senderId && await isEitherUserBlocked(admin, opts.senderId, participantId)) {
        throw new Error('Messaging is unavailable for this conversation');
      }
    }
  }

  // Direct client inserts into listing DMs are denied by RLS. Only the
  // authenticated participant checked against the listing and blocks above can send.
  const { data: inserted, error } = await (dm ? admin : supabase)
    .from('guild_messages')
    .insert({
      ...(proposal ? { id: proposal.requestId } : {}),
      thread_id: opts.threadId,
      sender_id: opts.senderId,
      body: trimmed,
    })
    .select('id, thread_id, sender_id, body, read_by, created_at')
    .single();

  if (proposal && error?.code === '23505') {
    const prior = await supabase.from('guild_messages').select('id,thread_id,sender_id,body,read_by,created_at')
      .eq('id',proposal.requestId).eq('thread_id',opts.threadId).eq('sender_id',opts.senderId).maybeSingle();
    if (!prior.error && prior.data?.body === trimmed)
      return { ...prior.data, delivery_channel:'in_app',sms_recipients:0 } as GuildMessageRow & {delivery_channel: 'in_app';sms_recipients:number};
  }
  if (error || !inserted) throw new Error(proposal ? 'Could not confirm proposal. Retry without editing.' : error?.message || 'Could not send message');

  const mergedParticipants = uniqueParticipants([...participants, opts.senderId]);
  if (mergedParticipants.length !== participants.length) {
    await admin
      .from('guild_threads')
      .update({ participant_ids: mergedParticipants })
      .eq('id', opts.threadId);
  }

  const deliveryChannel = opts.deliveryChannel ?? 'in_app';
  const notification = notifyGuildMessageRecipients(admin, {
    threadId: opts.threadId,
    threadType: thread.thread_type as GuildThreadType,
    senderId: opts.senderId,
    body: proposal ? proposalDeliveryCopy : dm ? 'You have a private message about a pair of shoes.' : trimmed,
    participantIds: mergedParticipants,
    link: opts.link,
    listingTitle: opts.listingTitle,
    deliveryChannel,
  });
  const smsRecipients = proposal ? await notification.catch(() => 0) : await notification;

  return {
    id: inserted.id as string,
    thread_id: inserted.thread_id as string,
    sender_id: inserted.sender_id as string,
    body: inserted.body as string,
    read_by: (inserted.read_by as string[]) ?? [],
    created_at: inserted.created_at as string,
    delivery_channel: deliveryChannel,
    sms_recipients: smsRecipients,
  };
}

/** Session thread — merges parents on small-group bookings into one roster thread. */
export async function ensureSessionGuildThread(
  supabase: SupabaseClient,
  tenantSlug: string,
  sessionId: string,
  parentUserId: string | null | undefined,
  coachUserId: string | null | undefined
): Promise<string | null> {
  if (!parentUserId || !coachUserId || parentUserId === coachUserId) return null;
  try {
    return await findOrCreateThread(supabase, {
      threadType: 'session',
      tenantSlug,
      sessionId,
      participantIds: [parentUserId, coachUserId],
      isPublic: false,
    });
  } catch (e) {
    console.warn('ensureSessionGuildThread failed', e);
    return null;
  }
}

export async function ensureSessionGuildThreadForParticipants(
  supabase: SupabaseClient,
  tenantSlug: string,
  sessionId: string,
  participantIds: string[]
): Promise<string | null> {
  const merged = uniqueParticipants(participantIds);
  if (merged.length < 2) return null;
  try {
    return await findOrCreateThread(supabase, {
      threadType: 'session',
      tenantSlug,
      sessionId,
      participantIds: merged,
      isPublic: false,
    });
  } catch (e) {
    console.warn('ensureSessionGuildThreadForParticipants failed', e);
    return null;
  }
}
