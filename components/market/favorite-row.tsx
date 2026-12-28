'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight, ImageOff } from 'lucide-react';
import { favoritePhotos, favoriteLabel, type FavoritePair } from '@/apps/mobile/lib/collector';
import { shoeName, sizeLabel } from '@/apps/mobile/lib/market-stories';

export function FavoriteRow({ pair }: { pair: FavoritePair }) {
  const [index, setIndex] = useState(0);
  const photo = favoritePhotos(pair)[index];
  return (
    <Link
      href={'/market/listing/' + pair.id}
      prefetch={false}
      className="flex min-w-0 items-center gap-3 rounded-xl border border-white/15 bg-white/[0.04] p-2.5 hover:border-accent/60 focus-visible:outline-accent"
    >
      {photo ? (
        <img
          src={photo}
          alt=""
          loading="lazy"
          className="size-20 shrink-0 rounded-lg bg-white object-contain sm:size-24"
          onError={() => setIndex(index + 1)}
        />
      ) : (
        <span className="grid size-20 shrink-0 place-items-center rounded-lg bg-white/10 sm:size-24">
          <ImageOff aria-label="Photo unavailable" className="text-white/60" />
        </span>
      )}
      <span className="min-w-0 flex-1 break-words">
        <strong className="block leading-tight">{shoeName(pair)}</strong>
        <span className="mt-1 block text-sm text-white/70">{sizeLabel(pair)}</span>
        <span className="block text-sm font-semibold text-accent-light">{favoriteLabel(pair)}</span>
      </span>
      <ChevronRight aria-hidden size={18} className="shrink-0 text-white/60" />
    </Link>
  );
}
