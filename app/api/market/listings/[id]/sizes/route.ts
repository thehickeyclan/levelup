import { NextRequest, NextResponse } from 'next/server';
import { requireMarketUser } from '@/lib/market/auth';
import {
  fetchListingSizes,
  normalizeSizeInputs,
  replaceListingSizes,
  supportsMultiSizeInventory,
  syncListingPrimarySize,
  type ListingSizeInput,
} from '@/lib/market/listing-sizes';

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase } = ctx;
  const { id } = await params;

  const sizes = await fetchListingSizes(supabase, id);
  return NextResponse.json({ sizes });
}

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase, user, tenant } = ctx;
  const { id } = await params;

  const { data: listing, error: loadErr } = await supabase
    .from('market_listings')
    .select('seller_id, wear_state, status,locked_buyer_id')
    .eq('id', id)
    .single();

  if (loadErr || !listing) {
    return NextResponse.json({ error: 'Listing not found' }, { status: 404 });
  }
  if (listing.seller_id !== user!.id) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  if (listing.locked_buyer_id || ['sold', 'traded'].includes(listing.status))
    return NextResponse.json({ error: 'Reserved or sold.' }, { status: 409 });
  const body = (await req.json().catch(() => ({}))) as {
    sizes?: { size_us: number | string; quantity: number | string }[];
  };

  const wearState = listing.wear_state as string | null;
  if (!supportsMultiSizeInventory(wearState)) {
    return NextResponse.json(
      { error: 'Multi-size inventory is only for BNIB and new (no box) listings.' },
      { status: 400 }
    );
  }

  const inputs: ListingSizeInput[] = (body.sizes ?? []).map((row) => ({
    size_us: Number(row.size_us),
    quantity: Number(row.quantity),
  }));

  const normalized = normalizeSizeInputs(inputs);
  if (!normalized.length) {
    return NextResponse.json({ error: 'Add at least one size with quantity.' }, { status: 400 });
  }

  const stamp = new Date().toISOString();
  const hold = await supabase
    .from('market_listings')
    .update({ locked_buyer_id: user!.id, locked_at: stamp })
    .eq('id', id)
    .eq('tenant_slug', tenant.slug)
    .eq('seller_id', user!.id)
    .eq('status', listing.status)
    .is('locked_buyer_id', null)
    .select('id')
    .maybeSingle();
  if (!hold.data) return NextResponse.json({ error: 'This pair is reserved.' }, { status: 409 });
  try {
    const { sizes, error } = await replaceListingSizes(supabase, id, normalized);
    if (error) {
      return NextResponse.json({ error }, { status: 500 });
    }

    await syncListingPrimarySize(supabase, id, sizes);

    return NextResponse.json({ sizes });
  } finally {
    await supabase
      .from('market_listings')
      .update({ locked_buyer_id: null, locked_at: null })
      .eq('tenant_slug', tenant.slug)
      .eq('id', id)
      .eq('locked_buyer_id', user!.id)
      .eq('locked_at', stamp);
  }
}
