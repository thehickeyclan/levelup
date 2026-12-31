'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { HomeShoe } from '@/lib/home/home-shoes';

export function ShoeCarousel({ shoes }: { shoes: HomeShoe[] }) {
  const rail = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const el = rail.current!;
    function sync() {
      const start = el.scrollLeft <= 1;
      const end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 1;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    }
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    el.addEventListener('scroll', sync);
    sync();
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', sync);
    };
  }, [shoes]);

  function move(direction: number) {
    const el = rail.current!;
    const [first, next] = el.querySelectorAll('li');
    if (next) el.scrollBy({ left: direction * (next.offsetLeft - first.offsetLeft) });
  }

  return (
    <div className="min-w-0">
      <div className="guild-featured-heading mb-3 flex min-h-11 items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-[0.14em] text-accent-light">Featured pairs</h2>
        {!(edges.start && edges.end) && (
          <div className="guild-featured-arrows flex gap-2">
            <button
              aria-label="Previous shoes"
              disabled={edges.start}
              onClick={() => move(-1)}
              className="grid size-11 place-items-center rounded-full border border-white/25 hover:border-accent disabled:opacity-30"
            >
              <ChevronLeft aria-hidden size={20} />
            </button>
            <button
              aria-label="Next shoes"
              disabled={edges.end}
              onClick={() => move(1)}
              className="grid size-11 place-items-center rounded-full border border-white/25 hover:border-accent disabled:opacity-30"
            >
              <ChevronRight aria-hidden size={20} />
            </button>
          </div>
        )}
      </div>
      <ul
        ref={rail}
        aria-label="Featured wrestling shoes"
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 motion-safe:scroll-smooth sm:gap-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {shoes.map((shoe, index) => (
          <li key={shoe.id} className="w-[calc(50%-6px)] shrink-0 snap-start sm:w-[calc((100%-32px)/3)] md:w-[calc(50%-8px)] lg:w-[calc((100%-32px)/3)]">
            <Link
              href={'/market/listing/' + shoe.id}
              prefetch={false}
              className="group block rounded-xl focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-accent-light"
            >
              <div className="aspect-[4/3] overflow-hidden rounded-xl bg-white">
                <img
                  src={shoe.image}
                  alt=""
                  loading={index < 3 ? 'eager' : 'lazy'}
                  decoding="async"
                  className="h-full w-full object-contain motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
                />
              </div>
              <h3 className="mt-2 line-clamp-2 min-h-10 break-words text-sm font-semibold">{shoe.name}</h3>
              <p className="mt-0.5 text-sm text-zinc-400">{shoe.size}</p>
              <p className="mt-1 text-sm font-bold text-accent-light sm:text-base">{shoe.label}</p>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
