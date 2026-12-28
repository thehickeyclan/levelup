import { requireMarketUser } from '@/lib/market/auth';
import { redirect } from 'next/navigation';
import { Collector } from '@/components/market/collector';
export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const ctx = await requireMarketUser();
  const { mode } = await searchParams;
  if (ctx.error)
    redirect(
      '/login?redirect=' + encodeURIComponent('/market/collect' + (mode === 'scan' ? '?mode=scan' : '')),
    );
  return <Collector key={ctx.user!.id} />;
}
