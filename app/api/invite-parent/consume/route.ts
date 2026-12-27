import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getTenantByDomain } from '@/config/tenants';
import { familyInviteKey } from '@/lib/invite-parent-token';

export async function POST(req: NextRequest) {
  const unavailable = () =>
    NextResponse.json(
      { error: 'Check the code and invited email address or ask for a new invitation.' },
      { status: 400 },
    );
  const tenant = getTenantByDomain(req.headers.get('host') ?? '');
  if (!tenant) return unavailable();
  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email || user.app_metadata?.training_age_group === 'teen') return unavailable();
  const body = await req.json().catch(() => null);
  if (
    body?.accept !== true ||
    typeof body.token !== 'string' ||
    body.token.length !== 36 ||
    typeof body.code !== 'string' ||
    !/^\d{12}$/.test(body.code)
  )
    return unavailable();
  const { data: account } = await supabase.from('users').select('role').eq('id', user.id).single();
  if (account?.role !== 'parent') return unavailable();
  const admin = createAdminClient(tenant.slug);
  const { data: invite, error } = await admin
    .from('family_join_invites')
    .delete()
    .eq('invite_key', familyInviteKey(body.token, user.email, body.code))
    .gt('expires_at', new Date().toISOString())
    .neq('primary_id', user.id)
    .select('athlete_id,primary_id')
    .maybeSingle();
  if (error || !invite) return unavailable();
  const { data: athlete } = await admin
    .from('youth_wrestlers')
    .select('parent_id,active')
    .eq('id', invite.athlete_id)
    .maybeSingle();
  if (!athlete?.active || athlete.parent_id !== invite.primary_id) return unavailable();
  const { error: linkError } = await admin
    .from('youth_wrestler_parents')
    .insert({ youth_wrestler_id: invite.athlete_id, parent_id: user.id });
  if (linkError && linkError.code !== '23505') return unavailable();
  return NextResponse.json({ ok: true });
}
