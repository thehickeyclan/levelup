import { requireMarketUser } from '@/lib/market/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { minimum } from '@/lib/market/offer-minimum';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { id } = await params,
    db = createAdminClient(ctx.tenant.slug);
  const { data } = await db
    .from('market_listings')
    .select('seller_id')
    .eq('id', id)
    .eq('tenant_slug', ctx.tenant.slug)
    .eq('seller_id', ctx.user!.id)
    .maybeSingle();
  if (!data) return Response.json({ error: 'Unavailable' }, { status: 404 });
  const setting = await minimum(db, ctx.tenant.slug, data.seller_id, id);
  return Response.json(setting, { headers: { 'Cache-Control': 'private, no-store' } });
}
