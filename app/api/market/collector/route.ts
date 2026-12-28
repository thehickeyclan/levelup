import { NextResponse } from 'next/server';
import { marketServer, requireMarketUser } from '@/lib/market/auth';
import {
  type Match,
  type Entry,
  choice,
  keyOf,
  match,
  memberBadge,
  validSize,
} from '@/apps/mobile/lib/collector';
import { canTrade } from '@/apps/mobile/lib/market-stories';
import { primaryListingImageUrl } from '@/lib/market/listing-images';
const error = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const select =
  'id,brand,model,size,status,price_cents,listing_type,open_to_trade,accepts_offers,seller_id,market_listing_sizes(size_us,quantity),market_listing_images(public_url,display_order)';
export async function GET() {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const db = marketServer(ctx.tenant.slug),
    tenant = ctx.tenant.slug,
    owner = ctx.user.id;
  const read = await db
    .from('market_collector')
    .select('id,kind,key,details')
    .eq('owner_id', owner)
    .eq('tenant_slug', tenant)
    .in('kind', ['private', 'want', 'size', 'pin'])
    .order('created_at', { ascending: false })
    .order('id')
    .limit(250);
  if (read.error) return error('Could not load your collection.', 503);
  const entries = read.data as Entry[],
    wants = entries.filter((e) => e.kind === 'want');
  const matches: Match[] = [];
  let limited = false;
  if (wants.length) {
    const pool = () =>
      db
        .from('market_listings')
        .select(select)
        .eq('tenant_slug', tenant)
        .eq('status', 'active')
        .is('locked_buyer_id', null)
        .order('created_at', { ascending: false })
        .order('id');
    // Never match private pairs. Reciprocal matches require both owners to opt in.
    const [stock, owned] = await Promise.all([
      pool()
        .neq('seller_id', owner)
        .in(
          'brand',
          Array.from(
            new Set(
              wants.flatMap((w) => {
                const b = w.details.brand;
                return [b, b.toUpperCase(), b.toLowerCase(), b[0].toUpperCase() + b.slice(1).toLowerCase()];
              }),
            ),
          ),
        )
        .limit(150),
      pool().eq('seller_id', owner).limit(150),
    ]);
    if (stock.error || owned.error) return error('Matching unavailable. Try again.', 503);
    limited = stock.data.length === 150 || owned.data.length === 150;
    const normalize = (p: (typeof stock.data)[number]) => ({
      ...p,
      available_sizes: p.market_listing_sizes.length
        ? p.market_listing_sizes.filter((s) => s.quantity > 0).map((s) => Number(s.size_us))
        : [Number(p.size)],
    });
    const mine = owned.data.map(normalize).filter(canTrade);
    const sellers = [...new Set(stock.data.filter(canTrade).map((p) => p.seller_id))];
    const others =
      sellers.length && mine.length
        ? await db
            .from('market_collector')
            .select('owner_id,details')
            .eq('tenant_slug', tenant)
            .eq('kind', 'want')
            .in('owner_id', sellers)
            .contains('details', { trade: true })
            .order('id')
            .limit(300)
        : null;
    for (const row of stock.data.map(normalize)) {
      const w = wants.find((w) => match(w.details, row));
      if (!w) continue;
      const exchange =
        w.details.trade && canTrade(row)
          ? mine.find((m) =>
              others?.data?.some(
                (o) => o.owner_id === row.seller_id && match({ ...o.details, budget: undefined }, m),
              ),
            )
          : null;
      matches.push({
        want: w.id,
        id: row.id,
        brand: row.brand,
        model: row.model,
        price_cents: row.price_cents,
        listing_type: row.listing_type,
        open_to_trade: row.open_to_trade,
        accepts_offers: row.accepts_offers,
        size: w.details.size,
        primary_image_url: primaryListingImageUrl(row.market_listing_images),
        exchange: exchange?.id,
      });
    }
  }
  return NextResponse.json(
    {
      entries,
      matches,
      limited,
      store: owner,
      founding: memberBadge(process.env.GUILD_FOUNDING_COLLECTORS, owner),
    },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
export async function POST(req: Request) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const tenant_slug = ctx.tenant.slug,
    db = marketServer(tenant_slug),
    owner_id = ctx.user.id;
  const body = await req.json().catch(() => null),
    kind = body?.kind;
  if (!['want', 'size', 'private', 'pin'].includes(kind)) return error('Choose a collection action.');
  const base = () =>
    db
      .from('market_collector')
      .delete()
      .eq('tenant_slug', tenant_slug)
      .eq('owner_id', owner_id)
      .eq('kind', kind);
  if (body.remove) {
    const { error: e } = await base().eq('id', body.remove);
    if (e) return error('Could not remove this item.');
  } else {
    let details = {},
      key = 'default';
    if (kind === 'size') {
      if (!validSize(body.size)) return error('Check your US men’s size.');
      details = { size: body.size };
    } else if (kind === 'pin') {
      const { data } = await db
        .from('market_listings')
        .select('id')
        .eq('tenant_slug', tenant_slug)
        .eq('seller_id', owner_id)
        .eq('status', 'active')
        .eq('id', body.listing)
        .maybeSingle();
      if (!data || ![0, 1, 2, 3].includes(body.slot)) return error('Choose an active pair and a pin slot.');
      key = String(body.slot);
      details = { listing: data.id };
      const clear = await base().contains('details', details).neq('key', key);
      if (clear.error) return error('Could not update pins.', 503);
      if (body.slot === 0) return NextResponse.json({ ok: true });
    } else {
      try {
        const pair = choice(body);
        key = keyOf(pair);
        details = kind === 'private' ? { brand: pair.brand, model: pair.model, size: pair.size } : pair;
      } catch (e) {
        return error((e as Error).message);
      }
    }
    const { error: e } = await db
      .from('market_collector')
      .upsert({ tenant_slug, owner_id, kind, key, details }, { onConflict: 'tenant_slug,owner_id,kind,key' });
    if (e) return error('Could not save. Try again.', 503);
  }
  await db
    .from('market_collector')
    .upsert(
      { tenant_slug, owner_id, kind: 'active', key: new Date().toISOString().slice(0, 10) },
      { onConflict: 'tenant_slug,owner_id,kind,key', ignoreDuplicates: true },
    );
  return NextResponse.json({ ok: true });
}
