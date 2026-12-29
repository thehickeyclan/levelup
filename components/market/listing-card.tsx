'use client';

import { sizeSuffix } from '@/apps/mobile/lib/market-intent';
import Link from 'next/link';
import { Heart, Images, Play } from 'lucide-react';
import type { MarketBrowseListing } from '@/lib/market/browse-listings';
import {
  canBuy,
  pairLabel,
  offerLabel,
  photos,
  shoeName,
  sizeLabel,
  wearLabel,
} from '@/apps/mobile/lib/market-stories';

export function MarketListingCard({
  preferredSize,
  listing,
  hearted,
  onHeartToggle,
  open,
}: {
  preferredSize?: number | null;
  listing: MarketBrowseListing;
  hearted: boolean;
  onHeartToggle: (id: string) => void;
  open: () => void;
}) {
  const shots = photos(listing),
    title = shoeName(listing);
  return (
    <article className="gm-card">
      <div className="gm-cover">
        {shots.length ? (
          <button className="gm-play" onClick={open} aria-label={'Open ' + title + ' story'}>
            <img src={shots[0]} loading="lazy" alt={title} />
            <span>
              <Play size={11} fill="currentColor" />
              {shots.length > 1 ? shots.length + ' photos' : 'Story'}
            </span>
          </button>
        ) : (
          <Link className="gm-missing" href={'/market/listing/' + listing.id + sizeSuffix(preferredSize)}>
            <Images size={22} /> View pair
          </Link>
        )}
        <button
          className="gm-heart"
          aria-pressed={hearted}
          aria-label={(hearted ? 'Unsave ' : 'Save ') + title}
          onClick={() => onHeartToggle(listing.id)}
        >
          <Heart size={19} fill={hearted ? '#bb2946' : 'none'} />
        </button>
      </div>
      <Link className="gm-info" href={'/market/listing/' + listing.id + sizeSuffix(preferredSize)}>
        <h3>{title}</h3>
        <p>
          {sizeLabel(listing)} · {wearLabel(listing)}
        </p>
        <div>
          <strong>{pairLabel(listing)}</strong>
          {canBuy(listing) && <span>{offerLabel(listing)}</span>}
        </div>
      </Link>
    </article>
  );
}
