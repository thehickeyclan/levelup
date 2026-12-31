import Link from 'next/link';
import { marketHelp } from '@/apps/mobile/lib/market-guide';
export const metadata = {
  alternates: { canonical: 'https://www.wrestlingguild.com/market/help' },
  description: 'Get help with Guild Market offers, shipping, payments, trades and reporting an issue.',
  title: 'Guild Market Help | Buying, selling and trading' };
export default async function Help({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  const { topic } = await searchParams;
  return (
    <main className="gm-store max-w-xl mx-auto px-5 py-8 pb-32">
      <Link href="/market" className="text-accent">
        ‹ Guild Market
      </Link>
      <h1 className="mt-6 mb-4 text-3xl font-bold">Market help</h1>
      {marketHelp.map(([key, label, body]) => (
        <details key={key} id={key} open={key === topic} className="scroll-mt-24 border-b border-border">
          <summary className="cursor-pointer py-5 font-semibold">{label}</summary>
          <p className="pb-6 text-base leading-relaxed text-muted-foreground">{body}</p>
        </details>
      ))}
    </main>
  );
}
