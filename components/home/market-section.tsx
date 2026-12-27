import { ArrowRight } from 'lucide-react';
import type { HomeShoe } from '@/lib/home/home-shoes';
import { ShoeCarousel } from './shoe-carousel';
import Link from 'next/link';

/** Compact homepage band for Guild Market — secondary to training, browsable without an account. */
export function MarketSection({ shoes }: { shoes?: HomeShoe[] }) {
  if (shoes?.length) {
    return (
      <section aria-labelledby="market-heading" className="border-t border-accent/20 bg-black">
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-9 md:py-14">
          <div className="flex items-center justify-between gap-2 sm:pr-28">
            <h2 id="market-heading" className="font-serif text-2xl font-bold sm:text-3xl">
              Guild Market
            </h2>
            <Link
              href="/market"
              className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm font-semibold text-accent-light"
            >
              View all <ArrowRight size={16} aria-hidden />
            </Link>
          </div>
          <p className="text-sm text-zinc-300 sm:pr-28 sm:text-base">Buy, sell or trade wrestling shoes.</p>
          <ShoeCarousel shoes={shoes} />
        </div>
      </section>
    );
  }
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
