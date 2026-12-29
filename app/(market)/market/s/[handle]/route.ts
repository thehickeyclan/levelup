import { getTenantFromRequestHeaders } from '@/config/tenants';
import { handleDb, handleTable, validId } from '@/lib/market/storefront-handles';
import { storefrontPath } from '@/apps/mobile/lib/storefront-handle';

export async function GET(req: Request, { params }: { params: Promise<{ handle: string }> }) {
  const tenant = getTenantFromRequestHeaders(req.headers);
  const { handle } = await params;
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
  if (tenant && /^[a-zA-Z][a-zA-Z0-9_]{3,19}$/.test(handle)) {
    const db = handleDb(tenant.slug);
    if (db) {
      const { data, error } = await db
        .from(handleTable)
        .select('seller_id,owner:users!inner(id)')
        .is('owner.archived_at', null)
        .eq('tenant_slug', tenant.slug)
        .eq('handle', handle.toLowerCase())
        .in('state', ['active', 'retired'])
        .maybeSingle();
      if (!error && validId(data?.seller_id)) {
        return new Response(null, {
          status: 307,
          headers: { ...headers, Location: storefrontPath(data!.seller_id) },
        });
      }
    }
  }
  return new Response('Storefront link unavailable.', { status: 404, headers });
}
