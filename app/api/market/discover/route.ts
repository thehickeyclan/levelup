import { NextResponse } from 'next/server';
import { optionalMarketUser, marketServer } from '@/lib/market/auth';
import { modelAliases, stockTerms, validSize } from '@/apps/mobile/lib/collector';
import { fetchMarketBrowseListings } from '@/lib/market/browse-listings';
function unavailable(stage: 'stock' | 'listings') {
  console.warn('[market/discover] unavailable', stage);
  return NextResponse.json(
    { error: 'Search unavailable. Try again.' },
    { status: 503, headers: { 'Retry-After': '1', 'Cache-Control': 'no-store' } },
  );
}
export async function GET(req: Request) {
  const ctx = await optionalMarketUser();
  if (ctx.error) return ctx.error;
  const sp = new URL(req.url).searchParams,
    term = (sp.get('q') || '').slice(0, 90),
    type = sp.get('type');
  const offset = Math.min(50000, Math.max(0, parseInt(sp.get('offset') || '0', 10) || 0)),
    take = 60;
  const db = marketServer(ctx.tenant.slug),
    tenant = ctx.tenant.slug;
  const { words, size } = stockTerms(term);
  const latest = tenant === 'guild' && type === 'latest';
  let q = db.from(latest ? 'guild_market_stock' : 'market_stock').select('id,sizes').eq('tenant_slug', tenant);
  for (const part of words) {
    const aliases = modelAliases(part, words);
    q = aliases.length
      ? q.or(aliases.map(term => 'words.ilike.%' + term + '%').join(','))
      : q.ilike('words', '%' + part + '%');
  }
  const brand = sp.get('brand')?.trim();
  if (brand && brand !== 'all') q = q.ilike('brand', brand.replace(/[%*_]/g, '').slice(0, 80));
  const selected = Number(sp.get('size')) || size;
  if (selected && validSize(selected)) q = q.contains('sizes', [selected]);
  if (type === 'buy') q = q.eq('buy', true);
  else if (type === 'trade') q = q.eq('swap', true);
  else if (type === 'offer') q = q.eq('offers', true);
  else if (type === 'rare' || type === 'grails') q = q.in('rarity', ['rare', 'grail']);
  else if (type === 'collection') q = q.in('listing_type', ['collection', 'vault']);
  else q = q.or('swap.eq.true,buy.eq.true,offers.eq.true');
  for (const k of ['minPrice', 'maxPrice'])
    if (sp.get(k) && Number.isFinite(Number(sp.get(k))))
      q = q.filter('price_cents', k === 'minPrice' ? 'gte' : 'lte', Math.round(Number(sp.get(k)) * 100));
  const condition = sp.get('condition');
  if (condition && condition !== 'all')
    q = ['bnib', 'new_no_box'].includes(condition)
      ? q.eq('wear_state', condition)
      : condition === 'new'
        ? q.in('wear_state', ['bnib', 'new_no_box'])
        : q.eq('condition', condition);
  if (!type || type === 'all') q = q.order('buy', { ascending: false, nullsFirst: false });
  if (latest) q = q.order('last_published_at', { ascending: false, nullsFirst: false });
  let stage: 'stock' | 'listings' = 'stock';
  try {
    const { data, error } = await q
      .order('created_at', { ascending: false })
      .order('id')
      .range(offset, offset + take);
    if (error || !data) return unavailable(stage);
    stage = 'listings';
    const ids = data.slice(0, take).map((x) => x.id);
    const listings = ids.length
      ? await fetchMarketBrowseListings(ctx.db, tenant, { allTypes: true, stockIds: ids, limit: take })
      : [];
    listings.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
    for (const item of listings) {
      const sizes: number[] = data.find((s) => s.id === item.id)?.sizes?.map(Number) ?? [];
      item.available_sizes = sizes;
      item.size = selected && sizes.includes(selected) ? selected : (sizes[0] ?? item.size);
    }
    if (ctx.user && term && !data.length && !offset) {
      const now = new Date().toISOString().slice(0, 13);
      try {
        await db
          .from('market_collector')
          .upsert(
            { tenant_slug: tenant, owner_id: ctx.user.id, kind: 'miss', key: now },
            { onConflict: 'tenant_slug,owner_id,kind,key', ignoreDuplicates: true },
          );
      } catch {
        // Optional miss counting must never block search.
      }
    }
    return NextResponse.json({ listings, more: data.length > take });
  } catch {
    return unavailable(stage);
  }
}
