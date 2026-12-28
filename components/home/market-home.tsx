import Link from 'next/link';
import { ArrowRight, ChevronDown, Plus, Smartphone } from 'lucide-react';
import { fetchLandingContent } from '@/lib/home/fetch-home-reviews';
import { MARKET_MENS_SHOE_SIZES, formatShoeSizeOptionLabel } from '@/lib/market/listing-sizes';
import { guildAppUrl } from './guild-app';
import { TrainingPreview } from './training-preview';
import type { CoachPreview } from '@/lib/home/coach-preview';
import { ShoeCarousel } from './shoe-carousel';

export async function MarketHome({ tenant, preview, guest }: {
  tenant: string;
  preview?: Promise<CoachPreview>;
  guest?: boolean;
}) {
  const [{ shoes }, training] = await Promise.all([fetchLandingContent(tenant, true), preview]);
  return (
    <div className="bg-black text-white">
      <section
        aria-labelledby="market-heading"
        className="border-b border-accent/30 bg-[radial-gradient(ellipse_at_top_left,#271e10,transparent_60%)]"
      >
        <div className={`mx-auto grid max-w-6xl gap-4 px-4 py-5 sm:px-9 md:gap-x-10 md:py-12 lg:py-16 ${shoes.length ? 'md:grid-cols-[2fr_3fr]' : ''}`}>
          <div className={shoes.length ? 'text-center md:self-end md:text-left' : 'text-center'}>
            <h1 id="market-heading" className="font-serif text-[clamp(2.25rem,11vw,3.5rem)] font-black leading-tight tracking-tight md:text-[clamp(2.25rem,5vw,4rem)]">
              Guild <em className="text-[#dbb570]">Market</em>
            </h1>
            <p className="mt-1 text-base text-zinc-200 lg:mt-2 lg:text-lg">Buy, sell or trade wrestling shoes.</p>
          </div>
          {shoes.length > 0 && (
            <div className="min-w-0 self-center md:col-start-2 md:row-span-2 md:row-start-1">
              <ShoeCarousel shoes={shoes} />
            </div>
          )}
          <form action="/market" method="get" className={`grid w-full max-w-md grid-cols-2 gap-2.5 self-start ${shoes.length ? 'mx-auto md:mx-0' : 'mx-auto'}`}>
            <label className="relative col-span-2">
              <span className="sr-only">Filter wrestling shoes by US size</span>
              <select name="size" defaultValue="" className="h-12 w-full appearance-none rounded-lg border border-white/25 bg-zinc-950 px-4 pr-12 text-base text-white focus-visible:outline-accent-light">
                <option value="">All shoe sizes</option>
                {MARKET_MENS_SHOE_SIZES.map((size) => (
                  <option key={size} value={size}>{formatShoeSizeOptionLabel(size)}</option>
                ))}
              </select>
              <ChevronDown aria-hidden size={18} className="pointer-events-none absolute right-4 top-4 text-accent-light" />
            </label>
            <button type="submit" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#dbb570] text-sm font-bold text-black hover:bg-[#ebc989] lg:text-base">
              Shop shoes <ArrowRight size={17} aria-hidden />
            </button>
            <Link href="/market/listing/new" className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-lg border border-accent/60 text-sm font-bold hover:bg-accent/10 lg:text-base">
              <Plus size={17} aria-hidden /> List a pair
            </Link>
          </form>
        </div>
      </section>
      <TrainingPreview preview={training ?? { coaches: [], total: null }} guest={guest} />
      <a href={guildAppUrl} className="flex min-h-14 items-center justify-center gap-2 border-t border-accent/25 bg-accent/10 text-sm font-bold text-accent-light hover:text-white">
        <Smartphone size={18} aria-hidden /> Get The Guild for iPhone <ArrowRight size={16} aria-hidden />
      </a>
    </div>
  );
}
