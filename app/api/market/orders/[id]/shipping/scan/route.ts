import { NextRequest, NextResponse } from 'next/server';
import { requireMarketUser } from '@/lib/market/auth';
import { callClaude, extractJsonFromClaude } from '@/lib/market/ai/client';
import { parseShippingLabelScan, SHIPPING_LABEL_SYSTEM_PROMPT } from '@/lib/market/ai/shipping-label';
import { getMarketOrderForUser } from '@/lib/market/order-access';
import { normalizeCarrier, trackingId } from '@/lib/market/shipping';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 10 * 1024 * 1024;

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireMarketUser();
  if (ctx.error) return ctx.error;
  const { supabase, tenant, user } = ctx;
  const { id: orderId } = await params;

  const order = await getMarketOrderForUser(supabase, orderId, user!.id, tenant.slug);
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });
  if (order.seller_id !== user!.id) {
    return NextResponse.json({ error: 'Only the seller can scan a shipping label' }, { status: 403 });
  }
  if (order.status !== 'paid') {
    return NextResponse.json({ error: 'Tracking can be added after payment' }, { status: 400 });
  }

  const formData = await req.formData();
  const file = formData.get('file') as File | null;
  if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
  if (!ALLOWED_TYPES.includes(file.type)) {
    return NextResponse.json({ error: 'Upload JPEG, PNG, or WebP' }, { status: 400 });
  }
  if (file.size > MAX_SIZE) {
    return NextResponse.json({ error: 'File must be under 10MB' }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  // A receipt may contain a home address. Extract tracking without keeping a copy.
  const mediaType = file.type;
  const claude = await callClaude(SHIPPING_LABEL_SYSTEM_PROMPT, [
    {
      type: 'image',
      source: {
        type: 'base64',
        media_type: mediaType,
        data: buffer.toString('base64'),
      },
    },
    { type: 'text', text: 'Extract tracking number and carrier from this shipping label or receipt.' },
  ]);

  let scan = null;
  if (claude.ok) {
    try {
      scan = parseShippingLabelScan(JSON.parse(extractJsonFromClaude(claude.result.text)));
    } catch {
      // Never log label contents.
    }
  }

  const tracking = trackingId(scan?.tracking_number);
  if (!scan || !tracking) {
    return NextResponse.json(
      {
        error: claude.ok
          ? 'Could not read tracking from this image — enter it manually.'
          : 'AI unavailable — enter tracking manually.',
        label_saved: false,
      },
      { status: claude.ok ? 422 : 503 },
    );
  }

  return NextResponse.json({
    scan: {
      tracking_number: tracking,
      carrier: normalizeCarrier(scan.carrier),
      confidence: scan.confidence,
    },
    label_saved: false,
  });
}
