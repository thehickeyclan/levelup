import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantByDomain } from '@/config/tenants';
import { createFamilyCode, familyInviteKey } from '@/lib/invite-parent-token';

type Context = { params: Promise<{ id: string }> };
const fail = (error: string, status = 403) => NextResponse.json({ error }, { status });
async function manage(req: NextRequest, { params }: Context) {
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) return fail('Method not allowed', 405);
  const { id } = await params;
  const tenant = getTenantByDomain(req.headers.get('host') ?? '');
  if (!tenant) return fail('Unknown site', 404);
  const db = await createClient(tenant.slug);
  const {
    data: { user },
  } = await db.auth.getUser();
  if (!user) return fail('Sign in first.', 401);
  const { data: account } = await db.from('users').select('role').eq('id', user.id).single();
  if (account?.role !== 'parent' || user.app_metadata?.training_age_group === 'teen')
    return fail('Use a parent account.');
  const admin = createAdminClient(tenant.slug);
  const { data: athlete } = await admin
    .from('youth_wrestlers')
    .select('parent_id,active')
    .eq('id', id)
    .maybeSingle();
  if (!athlete?.parent_id || !athlete.active) return fail('Family unavailable.');
  const primary = athlete.parent_id === user.id;
  const { data: links, error } = await admin
    .from('youth_wrestler_parents')
    .select('parent_id')
    .eq('youth_wrestler_id', id);
  if (error || !links) return fail('Unable to check family access.', 503);
  const others = links.map((l) => l.parent_id).filter((pid) => pid !== athlete.parent_id);
  if (!primary && !others.includes(user.id)) return fail('Family unavailable.');
  if (req.method === 'GET') {
    const ids = primary ? [athlete.parent_id, ...others] : [athlete.parent_id, user.id];
    const { data } = await admin.from('users').select('id,email').in('id', ids);
    return NextResponse.json({
      isPrimary: primary,
      parents: ids.map((parentId) => ({
        parentId,
        email: data?.find((row) => row.id === parentId)?.email ?? '',
        isPrimary: parentId === athlete.parent_id,
      })),
    });
  }
  if (req.method === 'POST') {
    if (!primary) return fail('Only the primary parent can invite another guardian.');
    const body = await req.json().catch(() => null);
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      email.length > 254 ||
      email === user.email?.toLowerCase()
    )
      return fail('Enter the other guardian’s email.', 400);
    const token = crypto.randomUUID();
    const code = createFamilyCode();
    const { error } = await admin.from('family_join_invites').upsert(
      {
        athlete_id: id,
        primary_id: user.id,
        invite_key: familyInviteKey(token, email, code),
        expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      },
      { onConflict: 'athlete_id' },
    );
    if (error) return fail('Could not create an invitation.', 503);
    return NextResponse.json(
      { code, url: 'https://www.wrestlingguild.com/invite-parent#' + token },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  }
  const target = primary ? req.nextUrl.searchParams.get('parentId') : user.id;
  if (primary) {
    const { error } = await admin
      .from('family_join_invites')
      .delete()
      .eq('athlete_id', id)
      .eq('primary_id', user.id);
    if (error) return fail('Could not cancel the invitation.', 503);
    if (!target) return NextResponse.json({ ok: true });
  }
  if (!target || !others.includes(target)) return fail('Choose a linked parent.', 400);
  const result = await admin
    .from('youth_wrestler_parents')
    .delete()
    .eq('youth_wrestler_id', id)
    .eq('parent_id', target);
  return result.error ? fail('Could not remove access.', 503) : NextResponse.json({ ok: true });
}
export { manage as GET, manage as POST, manage as DELETE };
