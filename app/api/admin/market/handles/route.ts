import { requireAdminApi } from '@/lib/admin-api-auth';
import {
  handlesEnabled,
  handlesReadable,
  handleReviewer,
  handleDb,
  handleTable,
  reviewHandle,
  reply,
  failure,
} from '@/lib/market/storefront-handles';

async function reviewer() {
  const auth = await requireAdminApi();
  if (!auth.ok) return { error: auth.response };
  if (!handleReviewer(auth.tenantSlug, auth.userId)) return { error: failure('Forbidden.', 403) };
  const db = handleDb(auth.tenantSlug);
  if (!db) return { error: failure() };
  const { data, error } = await db
    .from('users')
    .select('id')
    .eq('id', auth.userId)
    .eq('role', 'admin')
    .is('archived_at', null)
    .maybeSingle();
  if (error || data?.id !== auth.userId) return { error: failure('Forbidden.', 403) };
  return { auth, db };
}

export async function GET(req: Request) {
  if (!handlesReadable()) return failure('Not available.', 404);
  const term = new URL(req.url).searchParams.get('handle')?.trim().replace(/^@/, '').toLowerCase();
  if (!handlesEnabled() && !term) return failure('Not available.', 404);
  if (term && !/^[a-z][a-z0-9_]{3,19}$/.test(term)) return failure('Enter an exact handle.', 400);
  const ctx = await reviewer();
  if (ctx.error) return ctx.error;
  let query = ctx.db
    .from(handleTable)
    .select('id,handle,seller_id,state,owner:users!inner(id)')
    .is('owner.archived_at', null)
    .eq('tenant_slug', ctx.auth.tenantSlug)
    .not('seller_id', 'is', null);
  query = term
    ? query
        .eq('handle', term)
        .in('state', handlesEnabled() ? ['active', 'retired', 'pending'] : ['active', 'retired'])
    : query.eq('state', 'pending');
  const { data, error } = await query.order('created_at').order('id').limit(30);
  return error
    ? failure()
    : reply({
        rows: (data ?? []).map(({ id, handle, seller_id, state }) => ({ id, handle, seller_id, state })),
      });
}

export async function POST(req: Request) {
  if (!handlesReadable()) return failure('Not available.', 404);
  if (req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
    return failure('Invalid request.', 415);
  const body = await req.json().catch(() => null);
  // Read-only rollback freezes publication but never prevents removal of an abusive public link.
  if (!handlesEnabled() && body?.action !== 'block') return failure('Not available.', 404);
  if (!body) return failure('Invalid review.', 400);
  const ctx = await reviewer();
  if (ctx.error) return ctx.error;
  return reviewHandle(ctx.db, ctx.auth.tenantSlug, ctx.auth.userId, body);
}
