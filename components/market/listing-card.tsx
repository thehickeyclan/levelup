'use client';

import { sizeSuffix } from '@/apps/mobile/lib/market-intent';
import Link from 'next/link';
import { Heart, Images, Play } from 'lucide-react';
import type { MarketBrowseListing } from '@/lib/market/browse-listings';
import {
  cardCover,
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
  const href = '/market/listing/' + listing.id + sizeSuffix(preferredSize);
  const shots = photos(listing),
    title = shoeName(listing);
  return (
    <article className="gm-card">
      <div className="gm-cover">
        {shots.length ? (
          <>
            <Link className="gm-play" href={href} aria-label={'View ' + title}>
              <img
                src={listing.display_cover_url ?? cardCover(listing)}
                loading="lazy"
                alt={title}
                onError={event => {
                  if (listing.display_cover_url && event.currentTarget.getAttribute('src') === listing.display_cover_url) {
                    event.currentTarget.src = cardCover(listing);
                  }
                }}
              />
            </Link>
            <button className="gm-story-button" onClick={open} aria-label={'Watch ' + title + ' story'}>
              <span><Play size={11} fill="currentColor" />Story</span>
            </button>
          </>
        ) : (
          <Link className="gm-missing" href={href}>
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
      <Link className="gm-info" href={href}>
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
