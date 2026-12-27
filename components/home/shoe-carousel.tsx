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
    el.scrollBy({ left: direction * el.clientWidth * 0.86 });
  }

  return (
    <div className="relative mt-5">
      <ul
        ref={rail}
        aria-label="Recently listed wrestling shoes"
        className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 motion-safe:scroll-smooth sm:gap-4 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {shoes.map((shoe) => (
          <li key={shoe.id} className="w-[44%] shrink-0 snap-start sm:w-[30%] lg:w-[calc(25%-12px)]">
            <Link
              href={'/market/listing/' + shoe.id}
              prefetch={false}
              className="group block rounded-xl focus-visible:outline focus-visible:-outline-offset-2 focus-visible:outline-accent-light"
            >
              <div className="aspect-square overflow-hidden rounded-xl bg-white">
                <img
                  src={shoe.image}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="h-full w-full object-contain motion-safe:transition-transform motion-safe:duration-300 motion-safe:group-hover:scale-105"
                />
              </div>
              <h3 className="mt-3 truncate text-sm font-semibold sm:text-base">{shoe.name}</h3>
              <p className="mt-0.5 text-sm text-zinc-400">{shoe.size}</p>
              <p className="mt-1 text-sm font-bold text-accent-light sm:text-base">{shoe.label}</p>
            </Link>
          </li>
        ))}
      </ul>
      {!(edges.start && edges.end) && (
        <div className="absolute -top-[88px] right-0 hidden gap-2 sm:flex">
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
  );
}
