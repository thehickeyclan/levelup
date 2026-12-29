import { requireMarketUser, marketServer } from '@/lib/market/auth';
import { handlesEnabled, changeHandle, failure } from '@/lib/market/storefront-handles';

export async function POST(req: Request) {
  if (!handlesEnabled()) return failure('Not available.', 404);
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  if (!req.headers.get('content-type')?.startsWith('application/json'))
    return failure('Invalid request.', 415);
  const body = await req.json().catch(() => null);
  if (!body) return failure('Invalid request.', 400);
  return changeHandle(marketServer(ctx.tenant.slug), ctx.tenant.slug, ctx.user.id, body);
}
