import { sellerFallbackDisplayName } from '@/lib/market/seller';
import { conversationOffer } from '@/lib/market/accepts-offers';
import { isListingDM, validListingDMIdentity } from '@/lib/market/listing-dm';
import { NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantFromRequestHeaders } from '@/config/tenants';
import { formatEST } from '@/lib/format-date';
import { getThreadUnreadCount, MARKET_THREAD_TYPES } from '@/lib/guild-messaging';
import { MESSAGES_HOME_PATH } from '@/lib/in-app-messaging';
import { migrateLegacyCoachInquiriesForUser } from '@/lib/guild-coach-inquiry';

const THREAD_ICONS: Record<string, string> = {
  trade: '📦',
  order: '🛒',
  dispute: '⚠️',
  offer: '💬',
  listing_qa: '❓',
  session: '🎯',
  coach_inquiry: '💬',
  session_change: '🎯',
  group_session: '👥',
};

function threadLabel(threadType: string, title: string | null): string {
  const prefix = THREAD_ICONS[threadType] ?? '💬';
  if (title) return `${prefix} ${title}`;
  switch (threadType) {
    case 'trade':
      return `${prefix} Trade`;
    case 'order':
      return `${prefix} Order`;
    case 'dispute':
      return `${prefix} Marketplace dispute`;
    case 'offer':
      return `${prefix} Offer`;
    case 'listing_qa':
      return `${prefix} Listing Q&A`;
    case 'session':
      return `${prefix} Session`;
    case 'coach_inquiry':
      return `${prefix} Coach message`;
    case 'group_session':
      return `${prefix} Group session`;
    default:
      return `${prefix} Message`;
  }
}

export async function GET(req: Request) {
  const headersList = await headers();
  const tenant = getTenantFromRequestHeaders(headersList);
  if (!tenant) return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });

  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { data: userData } = await supabase.from('users').select('role').eq('id', user.id).single();
  const userRole = userData?.role ?? 'parent';
  const isCoach = userRole === 'coach';

  const admin = createAdminClient(tenant.slug);
  await migrateLegacyCoachInquiriesForUser(admin, tenant.slug, user.id);

  const requested = new URL(req.url).searchParams.get('thread');
  if (requested && !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(requested)) {
    return NextResponse.json({ threads: [], userRole });
  }
  const inbox = admin
    .from('guild_threads')
    .select(
      `
      id, tenant_slug, thread_type, is_public, listing_id, offer_id, trade_id, order_id, session_id,
      participant_ids, inquiry_parent_id, inquiry_coach_id, created_at,
      market_listings(brand, model, title, size, colorway, color_family, listing_type, status, price_cents, accepts_offers, open_to_trade, locked_buyer_id, seller_id, market_listing_images(public_url, clean_public_url, use_clean, display_order)),
      market_offers(id),
      market_trades(id),
      market_orders(order_ref), sent:guild_messages()
    `,
    )
    .eq('tenant_slug', tenant.slug)
    .eq('market_listings.tenant_slug', tenant.slug)
    .contains('participant_ids', [user.id])
    .order('created_at', { ascending: false })
    .order('id')
    .limit(80);
  // Opening a composer creates a thread. Empty DMs must not consume the inbox limit.
  const { data: threads, error: threadsError } = await (requested
    ? inbox.eq('id', requested)
    : inbox.or('thread_type.neq.listing_dm,sent.not.is.null'));

  if (threadsError) {
    console.error('guild inbox threads error:', threadsError);
    return NextResponse.json({ error: threadsError.message }, { status: 500 });
  }

  const visibleThreads = (threads ?? []).filter((t) => {
    const type = t.thread_type as string;
    if (isCoach && MARKET_THREAD_TYPES.has(type as never) && !isListingDM(t)) return false;
    return true;
  });

  type ListingImageRow = {
    public_url?: string | null;
    clean_public_url?: string | null;
    use_clean?: boolean | null;
    display_order?: number | null;
  };
  type InboxListing = NonNullable<Parameters<typeof conversationOffer>[0]> & {
    brand?: string | null;
    model?: string | null;
    title?: string | null;
    size?: number | null;
    colorway?: string | null;
    color_family?: string | null;
    seller_id?: string | null;
    market_listing_images?: ListingImageRow[] | null;
  };
  const listingImageUrl = (listing: InboxListing | null): string | null => {
    const images = [...(listing?.market_listing_images ?? [])].sort(
      (a, b) => (a.display_order ?? 0) - (b.display_order ?? 0),
    );
    const primary = images[0];
    if (!primary) return null;
    return primary.use_clean && primary.clean_public_url
      ? primary.clean_public_url
      : (primary.public_url ?? null);
  };

  const rows = await Promise.all(
    visibleThreads.map(async (t) => {
      const listing = (
        Array.isArray(t.market_listings) ? t.market_listings[0] : t.market_listings
      ) as InboxListing | null;
      if (t.thread_type === 'listing_dm' && !(await validListingDMIdentity(t, listing?.seller_id)))
        return null;
      let listingId = t.listing_id as string | null;
      let details = listing;
      let listingTitle = [listing?.brand, listing?.model].filter(Boolean).join(' ') || listing?.title || null;
      // The shoe photo and buyer/seller role make a marketplace row readable
      // at a glance in the inbox list.
      let listingImage = listingImageUrl(listing);
      let marketRole: 'buying' | 'selling' | null = listing?.seller_id
        ? listing.seller_id === user.id
          ? 'selling'
          : 'buying'
        : null;
      const order = t.market_orders as { order_ref?: string } | null;

      // Offer/order threads often carry no direct listing_id — resolve the
      // shoe through the offer or order so the row still names the pair.
      if (!listingId && (t.offer_id || t.order_id)) {
        try {
          let resolvedListingId: string | null = null;
          if (t.offer_id) {
            const { data: offer } = await admin
              .from('market_offers')
              .select('listing_id')
              .eq('tenant_slug', tenant.slug)
              .eq('id', t.offer_id)
              .maybeSingle();
            resolvedListingId = (offer?.listing_id as string | null) ?? null;
          }
          if (!resolvedListingId && t.order_id) {
            const { data: orderRow } = await admin
              .from('market_orders')
              .select('listing_id')
              .eq('tenant_slug', tenant.slug)
              .eq('id', t.order_id)
              .maybeSingle();
            resolvedListingId = (orderRow?.listing_id as string | null) ?? null;
          }
          if (resolvedListingId) {
            const { data: l } = await admin
              .from('market_listings')
              .select(
                'brand, model, title, size, colorway, color_family, listing_type, status, price_cents, accepts_offers, open_to_trade, locked_buyer_id, seller_id, market_listing_images(public_url, clean_public_url, use_clean, display_order)',
              )
              .eq('tenant_slug', tenant.slug)
              .eq('id', resolvedListingId)
              .maybeSingle();
            const resolved = (l as InboxListing | null) ?? null;
            listingId = resolvedListingId;
            details = resolved;
            listingTitle =
              [resolved?.brand, resolved?.model].filter(Boolean).join(' ') || resolved?.title || null;
            listingImage = listingImage ?? listingImageUrl(resolved);
            marketRole =
              marketRole ??
              (resolved?.seller_id ? (resolved.seller_id === user.id ? 'selling' : 'buying') : null);
          }
        } catch {
          // Row still renders with its generic label.
        }
      }

      let contextTitle: string | null = null;

      if (t.thread_type === 'session' && t.session_id) {
        const { data: sess } = await admin
          .from('sessions')
          .select('scheduled_datetime, athletes(first_name, last_name)')
          .eq('id', t.session_id)
          .maybeSingle();
        const coach = sess?.athletes as { first_name?: string; last_name?: string } | null;
        const coachName = coach ? [coach.first_name, coach.last_name].filter(Boolean).join(' ') : 'Coach';
        const when = sess?.scheduled_datetime
          ? formatEST(new Date(sess.scheduled_datetime as string), 'MMM d h:mm a')
          : '';
        contextTitle = when ? `${coachName} · ${when}` : coachName;
      } else if (t.thread_type === 'coach_inquiry') {
        const parentId = (t.inquiry_parent_id as string | null) ?? null;
        const coachId = (t.inquiry_coach_id as string | null) ?? null;
        const participantIds = ((t.participant_ids as string[]) ?? []).filter((id) => id !== user.id);
        const intended = user.id === coachId ? parentId : coachId;
        const otherId = intended && participantIds.includes(intended) ? intended : participantIds[0];

        if (otherId) {
          if (isCoach) {
            const [{ data: otherCoach }, { data: otherUser }] = await Promise.all([
              admin.from('athletes').select('first_name, last_name').eq('id', otherId).maybeSingle(),
              admin.from('users').select('first_name, last_name').eq('id', otherId).maybeSingle(),
            ]);
            const displayName = otherCoach
              ? [otherCoach.first_name, otherCoach.last_name].filter(Boolean).join(' ').trim()
              : [otherUser?.first_name, otherUser?.last_name].filter(Boolean).join(' ').trim();
            contextTitle = otherCoach ? `Coach ${displayName || 'Guild coach'}` : displayName || 'Parent';
          } else {
            const { data: coach } = await admin
              .from('athletes')
              .select('first_name, last_name')
              .eq('id', otherId)
              .maybeSingle();
            if (coach) {
              const coachName = [coach.first_name, coach.last_name].filter(Boolean).join(' ');
              contextTitle = coachName ? `Coach ${coachName}` : 'Coach';
            } else {
              const { data: parentUser } = await admin
                .from('users')
                .select('first_name, last_name')
                .eq('id', otherId)
                .maybeSingle();
              contextTitle =
                [parentUser?.first_name, parentUser?.last_name].filter(Boolean).join(' ').trim() || 'Member';
            }
          }
        }
      }

      const { data: lastMsg } = await admin
        .from('guild_messages')
        .select('id, body, created_at, sender_id')
        .eq('thread_id', t.id)
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .limit(1)
        .maybeSingle();

      // Session threads are auto-created at booking and inquiry threads at
      // first tap; with no messages they read as "the coach wrote you". Hide
      // them until someone actually speaks — the booking screen and coach
      // profile reopen the chat directly. Marketplace threads stay: they
      // represent a live transaction even before the first message.
      // An explicitly opened DM can be brand new. Keep it out of the recipient's
      // normal inbox until a message exists. Never return an email as its title.
      const dm = isListingDM(t);
      const startingChat = !lastMsg && (dm || t.thread_type === 'coach_inquiry') && requested === t.id;
      if (
        !lastMsg &&
        !startingChat &&
        (dm ||
          t.thread_type === 'session' ||
          t.thread_type === 'group_session' ||
          t.thread_type === 'coach_inquiry')
      ) {
        return null;
      }

      const unread = await getThreadUnreadCount(admin, t.id as string, user.id);
      // For a public question group, show the latest inbound question/reply,
      // not the seller's own last response. The preview and its author/ID
      // always come from the same message in this authorized thread.
      const qa = t.thread_type === 'listing_qa';
      let previewMessage = lastMsg;
      if (qa && lastMsg?.sender_id === user.id) {
        const { data: inbound } = await admin.from('guild_messages')
          .select('id, body, created_at, sender_id')
          .eq('thread_id', t.id).neq('sender_id', user.id)
          .order('created_at', { ascending: false }).order('id', { ascending: false })
          .limit(1).maybeSingle();
        if (inbound) previewMessage = inbound;
      }
      const counterpart = dm ? t.participant_ids?.find((id: string) => id !== user.id) : null;
      const author = qa ? previewMessage?.sender_id : counterpart;
      const publicAlias = author ? sellerFallbackDisplayName(author) : null;

      let href = `${MESSAGES_HOME_PATH}?thread=${t.id}`;
      if (t.thread_type === 'trade') href = `/market/trade/${t.trade_id}`;
      else if (t.thread_type === 'order') href = `/market/orders/${t.order_id}`;
      else if (t.thread_type === 'offer') href = `/market/offers`;
      else if (t.thread_type === 'listing_qa' && t.listing_id) {
        href = `/market/listing/${t.listing_id}`;
      } else if (t.thread_type === 'session' && t.session_id) {
        href = `/messages/${t.session_id}`;
      }

      return {
        id: t.id as string,
        thread_type: t.thread_type as string,
        title:
          t.thread_type === 'order' && order?.order_ref
            ? listingTitle
              ? `Order #${order.order_ref} · ${listingTitle}`
              : `Order #${order.order_ref}`
            : (contextTitle ??
              listingTitle ??
              threadLabel(t.thread_type as string, null).replace(/^\S+\s+/, '')),
        category: MARKET_THREAD_TYPES.has(t.thread_type as never)
          ? 'marketplace'
          : t.thread_type === 'coach_inquiry'
            ? 'direct'
            : 'training',
        label: threadLabel(
          t.thread_type as string,
          t.thread_type === 'order' && order?.order_ref
            ? `Order #${order.order_ref}`
            : (contextTitle ?? listingTitle),
        ),
        preview: previewMessage?.body
          ? `${previewMessage.sender_id === user.id ? 'You: ' : ''}${previewMessage.body as string}`
          : 'No messages yet',
        last_at: (lastMsg?.created_at as string) ?? (t.created_at as string),
        preview_at: (previewMessage?.created_at as string) ?? null,
        public_alias: publicAlias,
        preview_question_id: qa ? previewMessage?.id ?? null : null,
        unread,
        href,
        has_messages: Boolean(lastMsg),
        is_public: t.is_public,
        is_group: (t.participant_ids?.length ?? 0) > 2,
        listing_id: MARKET_THREAD_TYPES.has(t.thread_type as never) ? listingId : null,
        listing_action: dm && marketRole === 'buying' ? conversationOffer(details) : null,
        listing_size: details?.size ?? null,
        listing_color: details?.colorway?.trim() || details?.color_family || null,
        listing_image_url: MARKET_THREAD_TYPES.has(t.thread_type as never) ? listingImage : null,
        market_role: MARKET_THREAD_TYPES.has(t.thread_type as never) ? marketRole : null,
      };
    }),
  );

  const visibleRows = rows.filter((row): row is NonNullable<typeof row> => row !== null);
  visibleRows.sort((a, b) => new Date(b.last_at).getTime() - new Date(a.last_at).getTime());

  const query = new URL(req.url).searchParams.get('q')?.trim().toLowerCase() ?? '';
  if (!query) return NextResponse.json({ threads: visibleRows, userRole });

  const visibleIds = visibleRows.map((row) => row.id);
  const matchingMessageThreadIds = new Set<string>();
  if (visibleIds.length > 0) {
    const { data: matches } = await admin
      .from('guild_messages')
      .select('thread_id')
      .in('thread_id', visibleIds)
      .ilike('body', `%${query.replace(/[%_]/g, '\\$&')}%`)
      .limit(200);
    for (const match of matches ?? []) {
      if (match.thread_id) matchingMessageThreadIds.add(match.thread_id as string);
    }
  }

  const searched = visibleRows.filter(
    (row) =>
      matchingMessageThreadIds.has(row.id) ||
      row.label.toLowerCase().includes(query) ||
      row.title.toLowerCase().includes(query) ||
      row.preview.toLowerCase().includes(query) ||
      row.public_alias?.toLowerCase().includes(query),
  );
  return NextResponse.json({ threads: searched, userRole });
}
