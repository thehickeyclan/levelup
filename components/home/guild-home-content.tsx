import Link from 'next/link';
import { ArrowRight, Plus, Smartphone, Archive, ArrowLeftRight } from 'lucide-react';
import { guildAppUrl } from './guild-app';
import { TrainingPreview } from './training-preview';
import type { HomeShoe } from '@/lib/home/home-shoes';
import type { CoachPreview } from '@/lib/home/coach-preview';
import { ShoeCarousel } from './shoe-carousel';

export function GuildHomeContent({ shoes, training }: { shoes: HomeShoe[]; training: CoachPreview }) {
  return (
    <div className="guild-home-theme bg-background text-foreground">
      <section
        aria-labelledby="market-heading"
        className="guild-home-section border-b border-accent/30"
      >
        <div className={`guild-home-hero mx-auto grid max-w-6xl gap-4 px-4 py-5 sm:px-9 md:gap-x-10 md:py-8 lg:py-10 ${shoes.length ? 'md:grid-cols-[2fr_3fr]' : ''}`}>
          <div className={shoes.length ? 'md:self-center md:text-left' : 'text-left'}>
            <h1 id="market-heading" className="guild-home-title font-serif text-[clamp(2.25rem,11vw,3.5rem)] font-black leading-tight tracking-tight md:text-[clamp(2.25rem,5vw,4rem)]">
              The <em className="text-[#dbb570]">Guild</em>
            </h1>
            <p className="guild-home-intro mt-1 text-base text-zinc-200 lg:mt-2 lg:text-lg">Your wrestling world. Shop, collect and trade shoes. Find training that fits.</p>
          </div>
          <div className="text-sm font-bold text-accent-light md:col-start-1">Guild Market</div>
          <div className={`guild-home-actions grid w-full max-w-md grid-cols-2 gap-2.5 self-start md:col-start-1 md:row-start-3 ${shoes.length ? 'mx-auto md:mx-0' : 'mx-auto'}`}>
            <Link href="/market" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-[#dbb570] text-sm font-bold text-black hover:bg-[#ebc989] lg:text-base">
              Shop shoes <ArrowRight size={17} aria-hidden />
            </Link>
            <Link href="/market/listing/new" className="inline-flex min-h-12 items-center justify-center gap-1.5 rounded-lg border border-accent/60 text-sm font-bold hover:bg-accent/10 lg:text-base">
              <Plus size={17} aria-hidden /> Sell a pair
            </Link>
            <Link href="/market?type=trade" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/15 text-sm font-semibold"><ArrowLeftRight size={17} aria-hidden/> Trade</Link>
            <Link href="/market/my-listings" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/15 text-sm font-semibold"><Archive size={17} aria-hidden/> My Vault</Link>
          </div>
          {shoes.length > 0 && (
            <div className="min-w-0 self-center md:col-start-2 md:row-span-3 md:row-start-1">
              <ShoeCarousel shoes={shoes} />
            </div>
          )}
        </div>
      </section>
      <TrainingPreview preview={training} />
      <a href={guildAppUrl} className="flex min-h-14 items-center justify-center gap-2 border-t border-accent/25 bg-accent/10 text-sm font-bold text-accent-light hover:text-white">
        <Smartphone size={18} aria-hidden /> Get The Guild for iPhone <ArrowRight size={16} aria-hidden />
      </a>
    </div>
  );
}
