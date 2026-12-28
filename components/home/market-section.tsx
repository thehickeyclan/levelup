import { ArrowRight, Plus } from 'lucide-react';
import type { HomeShoe } from '@/lib/home/home-shoes';
import { ShoeCarousel } from './shoe-carousel';
import Link from 'next/link';

/** The homepage keeps both Market actions available even if the feed times out. */
export function MarketHero({ shoes }: { shoes: HomeShoe[] }) {
  return (
    <section
      aria-labelledby="market-heading"
      className="border-b border-accent/30 bg-[radial-gradient(ellipse_at_top_left,#271e10,transparent_60%)]"
    >
      <div className={`mx-auto grid max-w-6xl items-center gap-4 px-5 py-6 sm:px-9 md:gap-8 md:py-10 lg:py-12 ${shoes.length ? 'md:grid-cols-[2fr_3fr]' : ''}`}>
        <div className={shoes.length ? 'text-center md:text-left' : 'text-center'}>
          <h1 id="market-heading" className="font-serif text-[clamp(2.25rem,11vw,3.5rem)] font-black leading-tight tracking-tight md:text-[clamp(2.25rem,5vw,4rem)]">
            Guild <em className="text-[#dbb570]">Market</em>
          </h1>
          <p className="mt-2 text-base text-zinc-200 lg:text-lg">Buy, sell or trade wrestling shoes.</p>
          <div className={`mt-5 flex flex-wrap justify-center gap-2 ${shoes.length ? 'md:justify-start' : ''}`}>
            <Link
              href="/market"
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#dbb570] px-4 text-sm font-bold text-black hover:bg-[#ebc989] lg:px-5 lg:text-base"
            >
              Shop shoes <ArrowRight size={17} aria-hidden />
            </Link>
            <Link
              href="/market/listing/new"
              className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-lg border border-accent/60 px-3 text-sm font-bold hover:bg-accent/10 lg:px-5 lg:text-base"
            >
              <Plus size={17} aria-hidden /> List a pair
            </Link>
          </div>
          <Link href="/training?tab=coaches" className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-accent-light hover:text-white">
            Find a coach <ArrowRight size={15} aria-hidden />
          </Link>
        </div>
        {shoes.length > 0 && <ShoeCarousel shoes={shoes} />}
      </div>
    </section>
  );
}

export function MarketSection() {
  return (
    <section className="border-t border-accent/20 bg-black py-10 px-4">
      <div className="max-w-4xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-4 text-center md:text-left">
        <div className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-[0.25em] text-accent">Guild Market</p>
          <h2 className="font-serif text-xl md:text-2xl text-white">Buy, sell, and trade wrestling shoes.</h2>
          <p className="text-sm text-zinc-300">Browse without an account. Add photos to start a listing.</p>
        </div>
        <Link
          href="/market"
          className="inline-flex items-center justify-center self-center md:self-auto rounded-full border border-accent/60 px-6 py-2.5 text-sm font-semibold text-accent hover:bg-accent hover:text-black transition-colors whitespace-nowrap"
        >
          Browse the Market
        </Link>
      </div>
    </section>
  );
}
