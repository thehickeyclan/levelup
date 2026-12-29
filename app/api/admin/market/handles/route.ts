import { requireAdminApi } from '@/lib/admin-api-auth';
import { marketServer } from '@/lib/market/auth';
import {
  handlesEnabled,
  handleTable,
  reviewHandle,
  reply,
  failure,
} from '@/lib/market/storefront-handles';

export async function GET(req: Request) {
  if (!handlesEnabled()) return failure('Not available.', 404);
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  const term = new URL(req.url).searchParams.get('handle')?.trim().replace(/^@/, '').toLowerCase();
  let query = marketServer(auth.tenantSlug)
    .from(handleTable)
    .select('id,handle,seller_id,state')
    .eq('tenant_slug', auth.tenantSlug)
    .not('seller_id', 'is', null);
  query = term
    ? query.eq('handle', term.slice(0, 21)).in('state', ['active', 'retired', 'pending'])
    : query.eq('state', 'pending');
  const { data, error } = await query.order('created_at').order('id').limit(30);
  return error ? failure() : reply({ rows: data });
}

export async function POST(req: Request) {
  if (!handlesEnabled()) return failure('Not available.', 404);
  const auth = await requireAdminApi();
  if (!auth.ok) return auth.response;
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return failure('Invalid request.', 415);
  const body = await req.json().catch(() => null);
  if (!body) return failure('Invalid review.', 400);
  return reviewHandle(marketServer(auth.tenantSlug), auth.tenantSlug, auth.userId, body);
}
