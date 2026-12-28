import { NextRequest, NextResponse } from 'next/server';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantFromRequestHeaders } from '@/config/tenants';
import { createNotification } from '@/lib/notifications';

const TARGET_TYPES = new Set(['listing', 'thread', 'message', 'user', 'activity']);

/**
 * Private chat reports go directly to the staff queue, without an alert containing user details.
 */
export async function POST(req: NextRequest) {
  try {
    const headersList = await headers();
    const tenant = getTenantFromRequestHeaders(headersList);
    if (!tenant) return NextResponse.json({ error: 'Tenant not found' }, { status: 404 });

    const supabase = await createClient(tenant.slug);
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = (await req.json().catch(() => ({}))) as {
      listingDM?: boolean;
      targetType?: string;
      targetId?: string;
      reason?: string;
    };
    const targetType = (body.targetType || '').trim();
    const targetId = (body.targetId || '').trim();
    const reason = (body.reason || '').trim().slice(0, 500);
    if (!TARGET_TYPES.has(targetType) || !targetId) {
      return NextResponse.json({ error: 'targetType and targetId are required' }, { status: 400 });
    }

    const admin = createAdminClient(tenant.slug);
    if (targetType === 'thread' || targetType === 'message') {
      // Older iOS clients have no listingDM flag. Classify by the actual target.
      let threadId = targetId;
      if (targetType === 'message') {
        const { data: message } = await supabase.from('guild_messages').select('thread_id')
          .eq('id', targetId).maybeSingle();
        if (!message) return NextResponse.json({ error: 'Message unavailable' }, { status: 404 });
        threadId = message.thread_id;
      }
      const { data: thread } = await supabase.from('guild_threads')
        .select('id,thread_type,is_public,participant_ids')
        .eq('tenant_slug', tenant.slug).eq('id', threadId).maybeSingle();
      if (!thread) return NextResponse.json({ error: 'Thread unavailable' }, { status: 404 });
      if (thread.thread_type === 'listing_dm') {
        const members = thread.participant_ids as string[];
        const other = members?.find(id => id && id !== user.id);
        if (thread.is_public || !other || members.length !== 2 || !members.includes(user.id)) {
          return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        }
        const block = reason === 'Blocked by user';
        if (block) {
          const { error } = await supabase.from('guild_message_blocks').upsert(
            { blocker_id: user.id, blocked_id: other }, { ignoreDuplicates: true }
          );
          if (error) return NextResponse.json({ error: 'Could not block' }, { status: 500 });
        }
        const { error } = await admin.from('content_reports').insert({
          tenant_slug: tenant.slug, target_type: targetType, target_id: targetId,
          reason: reason || 'Market DM reported', is_block: block, reported_by: user.id, reporter_email: '',
        });
        if (error) return NextResponse.json({ error: 'Could not submit report' }, { status: 500 });
        return NextResponse.json({ ok: true });
      }
    }
    if (body.listingDM) return NextResponse.json({ error: 'Invalid chat' }, { status: 400 });
    const { data: admins } = await admin.from('users').select('id').eq('role', 'admin');
    const reporter = user.email ?? user.id;
    // A block is a preference, not an incident: keep admin visibility but skip
    // the urgent "review within 24 hours" framing reserved for real reports.
    const isBlock = reason === 'Blocked by user';

    // Persist to the admin review queue (/admin/compliance). Tolerates the
    // table not existing yet — migrations are hand-applied to production.
    try {
      const { error: queueError } = await admin.from('content_reports').insert({
        tenant_slug: tenant.slug,
        target_type: targetType,
        target_id: targetId,
        reason,
        is_block: isBlock,
        reported_by: user.id,
        reporter_email: user.email ?? '',
      });
      if (queueError) console.error('content report queue insert:', queueError.message);
    } catch (queueError) {
      console.error('content report queue:', queueError);
    }

    const title = isBlock ? `User blocked a ${targetType} (FYI)` : `Content report: ${targetType}`;
    const notifBody = isBlock
      ? `${reporter} blocked a ${targetType}. No action needed unless a pattern emerges.`
      : `${reporter} reported a ${targetType}${reason ? ` — "${reason}"` : ''}. Review within 24 hours.`;
    for (const row of admins ?? []) {
      await createNotification(admin, {
        user_id: row.id as string,
        type: 'content_report',
        title,
        body: notifBody,
        data: { target_type: targetType, target_id: targetId, reported_by: user.id, is_block: isBlock },
      });
    }

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error('content report:', e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
