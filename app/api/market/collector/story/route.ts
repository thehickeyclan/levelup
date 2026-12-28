import { createElement as h } from 'react';
import { ImageResponse } from 'next/og';
import { NextResponse } from 'next/server';
import { requireMarketUser, marketServer } from '@/lib/market/auth';
import { safeShare } from '@/apps/mobile/lib/collector';

// No public upload or URL. Render only owner-selected Wanted records, never a private pair or budget.
export async function POST(req: Request) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const body = await req.json().catch(() => null);
  const ids = body?.ids;
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 5 ||
    ids.some((id) => typeof id !== 'string' || !/^[0-9a-f-]{36}$/i.test(id))
  )
    return NextResponse.json({ error: 'Choose up to five pairs.' }, { status: 400 });
  const rows = await marketServer(ctx.tenant.slug)
    .from('market_collector')
    .select('id,details')
    .eq('tenant_slug', ctx.tenant.slug)
    .eq('owner_id', ctx.user.id)
    .eq('kind', 'want')
    .in('id', ids);
  if (rows.error || rows.data.length !== ids.length)
    return NextResponse.json({ error: 'Refresh your Wanted list.' }, { status: 409 });
  const lines = safeShare(ids.map((id) => rows.data.find((row) => row.id === id)!.details));
  const gold = '#dbb877';
  const label = (text: string, fontSize: number, color = 'white') =>
    h('div', { style: { display: 'flex', fontSize, color, fontWeight: 700 } }, text);
  const children = lines.flatMap((line) => {
    const [shoe, size] = line.split(' · US M ');
    return [
      h(
        'div',
        {
          style: {
            display: 'flex',
            flexDirection: 'column',
            borderTop: '2px solid #383838',
            paddingTop: 24,
            paddingBottom: 20,
          },
        },
        label(shoe, Math.min(lines.length === 1 ? 86 : 56, Math.max(28, Math.floor(1400 / shoe.length)))),
        label('US M ' + size, lines.length === 1 ? 144 : 52, gold),
      ),
    ];
  });
  const image = new ImageResponse(
    h(
      'div',
      {
        style: {
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#090909',
          width: '100%',
          height: '100%',
          padding: '240px 80px 300px',
          justifyContent: 'space-between',
        },
      },
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column' } },
        label('G U I L D   M A R K E T', 44, gold),
        label('MOST WANTED', 108),
      ),
      h('div', { style: { display: 'flex', flexDirection: 'column' } }, ...children),
      h(
        'div',
        { style: { display: 'flex', flexDirection: 'column' } },
        label('Have a pair? List it on Guild.', 46, gold),
        label('wrestlingguild.com/market', 38),
      ),
    ),
    { width: 1080, height: 1920 },
  );
  return NextResponse.json(
    { png: Buffer.from(await image.arrayBuffer()).toString('base64') },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}
