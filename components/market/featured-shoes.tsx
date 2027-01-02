import { useState } from 'react';
import Link from 'next/link';
import type { MarketBrowseListing } from '@/lib/market/browse-listings';

// Only show reviewed public covers. A changed photo or color needs a fresh review.
const picks = [
  {
    id: 'e1429bdc-5293-4893-861c-2c1ebf63ea04', photo: '1782179445593-0.jpg',
    color: 'Teal / Light Blue Mesh / Pink-Red Stripes / Yellow Laces / Red Collar',
    label: 'Adidas Combat Speed', detail: 'West Germany · Teal',
  },
  {
    id: '55fd68ca-0708-411f-b860-c7da17c2dc58', photo: '1781897495757.jpg',
    color: 'Pink', label: 'Cronin Combat Speed', detail: 'Pink',
  },
  {
    id: '74ae171f-1c5c-4804-ad4d-a869d2031f03', photo: '1782177932399-5.jpg',
    color: 'Russian Original — Royal Blue / Red / White', label: 'ASICS EX-EO', detail: 'Russians · Blue / Red',
  },
];

export function FeaturedShoes({ listings }: { listings: MarketBrowseListing[] }) {
  const [failed, setFailed] = useState<string[]>([]);
  const cards = picks.flatMap(pick => {
    const pair = listings.find(row => row.id === pick.id);
    if (!pair || failed.includes(pair.id) || pair.listing_type !== 'collection' || !pair.accepts_offers ||
        pair.colorway !== pick.color || pair.display_cover_url ||
        !pair.primary_image_url?.endsWith('/' + pick.id + '/' + pick.photo)) return [];
    return [<Link key={pair.id} prefetch={false} href={'/market/listing/' + pair.id}
      className="group flex w-40 shrink-0 snap-start flex-col items-center rounded-xl border border-black/10 bg-white p-2 text-center hover:border-black/40 focus-visible:outline-offset-[-3px] sm:w-auto sm:flex-1 lg:flex-row lg:justify-center lg:gap-3 lg:text-left">
      <img src={pair.primary_image_url} alt="" width={96} height={60}
        className="h-14 w-24 object-contain transition-transform group-hover:scale-105 motion-reduce:transform-none"
        onError={() => setFailed(ids => [...ids, pair.id])} />
      <span className="text-xs font-semibold leading-4 text-slate-950">{pick.label}
        <span className="block text-[11px] font-normal text-slate-600">{pick.detail}</span>
      </span>
    </Link>];
  });
  if (!cards.length) return null;
  return <section aria-label="Featured Shoes" className="mt-3">
    <h2 className="mb-1.5 text-sm font-bold">Featured Shoes</h2>
    <div className="flex snap-x snap-mandatory gap-2 overflow-x-auto">{cards}</div>
  </section>;
}
