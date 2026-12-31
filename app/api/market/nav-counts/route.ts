import { NextResponse } from 'next/server';
import { marketServer, requireMarketUser } from '@/lib/market/auth';
import { loadMarketNavCounts, unknownMarketCounts } from '@/lib/market/nav-counts';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'private, no-store' };
export async function GET(req: Request) {
  const ctx = await requireMarketUser();
  if (ctx.error) { ctx.error.headers.set('Cache-Control', headers['Cache-Control']); return ctx.error; }
  // This header is a mismatch guard only; authorization comes from the verified session.
  if (req.headers.get('x-market-count-owner') !== ctx.user.id || ctx.tenant.slug !== 'guild') {
    return NextResponse.json({ error: 'Account changed' }, { status: 403, headers });
  }
  if (!ctx.role) return NextResponse.json(unknownMarketCounts, { status: 503, headers });
  try {
    const counts = await loadMarketNavCounts(ctx.supabase, marketServer(ctx.tenant.slug), ctx.tenant.slug, ctx.user.id, ctx.role);
    return NextResponse.json(counts, { headers });
  } catch {
    return NextResponse.json(unknownMarketCounts, { headers, status: 503 });
  }
}
