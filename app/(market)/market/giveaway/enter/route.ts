import { activeGiveaway } from '@/lib/market/giveaway';

export const dynamic = 'force-dynamic';

// Check again at tap time, including tabs left open past the deadline.
export function GET() {
  return new Response(null, {
    status: 303,
    headers: {
      Location: activeGiveaway()?.post ?? '/market/giveaway',
      'Cache-Control': 'private, no-store',
      'Referrer-Policy': 'no-referrer',
    },
  });
}
