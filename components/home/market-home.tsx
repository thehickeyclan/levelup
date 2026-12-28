import Link from 'next/link';
import { ArrowRight, ChevronDown, Plus, Smartphone } from 'lucide-react';
import { fetchLandingContent } from '@/lib/home/fetch-home-reviews';
import { MARKET_MENS_SHOE_SIZES, formatShoeSizeOptionLabel } from '@/lib/market/listing-sizes';
import { guildAppUrl } from './guild-app';
import { ShoeCarousel } from './shoe-carousel';

export async function MarketHome({ tenant }: { tenant: string }) {
  const { shoes } = await fetchLandingContent(tenant, true);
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
      <section aria-label="Wrestling training" className="mx-auto grid max-w-6xl gap-5 px-5 py-7 sm:px-9 md:grid-cols-2 md:gap-10 md:py-10">
        <div id="open-sessions" className="scroll-mt-20">
          <h2 className="font-serif text-2xl font-bold">Looking for training?</h2>
          <p className="mt-1 text-sm text-zinc-300">Book a private lesson or join a small group.</p>
          <div className="mt-1 flex flex-wrap gap-x-5">
            <Link href="/training?tab=coaches" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent-light hover:text-white">
              Find a coach <ArrowRight size={15} aria-hidden />
            </Link>
            <Link href="/training?tab=sessions" className="inline-flex min-h-11 items-center text-sm font-semibold hover:text-accent-light">
              Open sessions
            </Link>
          </div>
        </div>
        <div className="border-t border-white/15 pt-5 md:border-l md:border-t-0 md:pl-10 md:pt-0">
          <h2 className="font-serif text-2xl font-bold">For coaches</h2>
          <p className="mt-1 text-sm text-zinc-300">Set your rates, share your schedule and manage bookings.</p>
          <div className="mt-1 flex flex-wrap gap-x-5">
            <Link href="/signup/coach" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-accent-light hover:text-white">
              Coach signup <ArrowRight size={15} aria-hidden />
            </Link>
            <Link href="/coaches" className="inline-flex min-h-11 items-center text-sm font-semibold hover:text-accent-light">How it works</Link>
          </div>
        </div>
      </section>
      <a href={guildAppUrl} className="flex min-h-14 items-center justify-center gap-2 border-t border-accent/25 bg-accent/10 text-sm font-bold text-accent-light hover:text-white">
        <Smartphone size={18} aria-hidden /> Get The Guild for iPhone <ArrowRight size={16} aria-hidden />
      </a>
    </div>
  );
}
