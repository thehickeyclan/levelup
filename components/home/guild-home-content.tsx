import Link from 'next/link';
import { ArrowRight, Smartphone } from 'lucide-react';
import { guildAppUrl } from './guild-app';
import { TrainingPreview } from './training-preview';
import type { HomeShoe } from '@/lib/home/home-shoes';
import type { Storefront } from '@/lib/home/storefront';
import type { CoachPreview } from '@/lib/home/coach-preview';

function PairTile({ shoe, featured = false }: { shoe: HomeShoe; featured?: boolean }) {
  return (
    <Link href={'/market/listing/' + shoe.id} prefetch={false}
      className={`group min-w-0 rounded-xl focus-visible:outline-offset-[-2px] ${featured ? 'w-[46%] shrink-0 snap-start sm:w-auto sm:flex-1' : ''}`}>
      <span className="block overflow-hidden rounded-2xl bg-white">
        <img src={shoe.image} alt="" loading={featured ? 'eager' : 'lazy'}
          className={`w-full object-contain ${featured ? 'h-28 scale-[1.65] md:h-40' : 'aspect-[5/4] md:h-44'}`} />
      </span>
      <span className="mt-2 block break-words text-sm font-bold leading-tight group-hover:underline md:text-base">{shoe.name}</span>
      <span className="mt-1 block text-xs text-zinc-300 md:text-sm">{shoe.size}</span>
      {!featured && <span className="mt-1 block text-sm font-semibold">{shoe.label}</span>}
    </Link>
  );
}

export function GuildHomeContent({ store, training }: { store: Storefront; training: CoachPreview }) {
  const { brands, featured, latest } = store;
  return (
    <div className="guild-home-theme bg-background text-foreground">
      <section aria-labelledby="market-heading" className="border-b border-accent/30">
        <div className="mx-auto max-w-6xl px-4 pb-7 pt-3 sm:px-9 md:py-7">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
            <h1 id="market-heading" className="text-2xl font-extrabold tracking-tight md:text-4xl">Guild Market</h1>
            <div className="flex flex-wrap items-center gap-3 text-sm font-semibold md:gap-6">
              <Link href="/market/listing/new" className="inline-flex min-h-11 items-center">Sell a pair</Link>
              <Link href="/market" className="inline-flex min-h-11 items-center gap-1 rounded-full bg-[#dbb570] px-3 font-bold text-black hover:bg-[#ebc989]">
                Shop shoes <ArrowRight size={16} aria-hidden />
              </Link>
            </div>
          </div>
          {brands.length > 0 && (
            <nav aria-label="Shop by brand" className="mt-3 flex snap-x gap-2 overflow-x-auto pb-1 md:gap-3">
              {brands.map(({ brand, image, href }) => (
                <Link key={brand} href={href} prefetch={false}
                  className="flex min-w-[4.75rem] flex-1 snap-start flex-col items-center justify-center gap-1 rounded-xl border border-white/15 bg-white p-1.5 text-xs font-semibold text-black hover:underline focus-visible:outline-offset-[-3px] md:text-sm lg:flex-row">
                  <img alt="" src={image} className="h-10 w-14 object-contain md:h-12" />
                  {brand}
                </Link>
              ))}
            </nav>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-between gap-x-2 md:mt-4">
            {featured.length > 0 && <h2 className="text-lg font-bold tracking-tight md:text-2xl">Featured pairs</h2>}
            <div className="flex flex-wrap gap-4 text-sm font-semibold">
              <Link href="/market?type=trade" className="inline-flex min-h-11 items-center">Trade</Link>
              <Link href="/market/my-listings" className="inline-flex min-h-11 items-center">My Vault</Link>
            </div>
          </div>
          {featured.length > 0 && (
            <div className="flex snap-x gap-3 overflow-x-auto pb-1 sm:gap-4">
              {featured.map(shoe => <PairTile key={shoe.id} shoe={shoe} featured />)}
            </div>
          )}
          {latest.length > 0 && (
            <>
              <h2 className="mb-3 mt-5 text-lg font-bold tracking-tight md:text-2xl">Latest pairs</h2>
              <div className="grid grid-cols-2 gap-x-3 gap-y-5 sm:grid-cols-4 sm:gap-4">
                {latest.map(shoe => <PairTile key={shoe.id} shoe={shoe} />)}
              </div>
            </>
          )}
        </div>
      </section>
      <TrainingPreview preview={training} />
      <aside aria-label="RecruitWrestlers" className="mx-auto max-w-6xl px-4 pb-5 sm:px-9">
        <a href="https://www.recruitwrestlers.com/create-profile" referrerPolicy="no-referrer"
          className="flex items-center gap-3 rounded-2xl border border-white/15 p-3 hover:bg-accent/10">
          <img src="/logos/recruitwrestlers-mark.svg" width={48} height={48} alt=""
            className="h-12 w-12 shrink-0 rounded-xl bg-[#0b1426] p-2" />
          <span className="min-w-0 break-words">
            <span className="block text-xs font-semibold text-zinc-300">RecruitWrestlers</span>
            <span className="block text-sm"><strong>Get recruited.</strong> Claim your free wrestler profile.</span>
          </span>
          <ArrowRight size={18} className="ml-auto shrink-0" aria-hidden />
        </a>
      </aside>
      <a href={guildAppUrl} className="flex min-h-14 items-center justify-center gap-2 border-t border-accent/25 bg-accent/10 text-sm font-bold text-accent-light hover:text-white">
        <Smartphone size={18} aria-hidden /> Get The Guild for iPhone <ArrowRight size={16} aria-hidden />
      </a>
    </div>
  );
}
