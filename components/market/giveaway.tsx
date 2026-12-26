import Link from 'next/link';
import Image from 'next/image';
import { ArrowUpRight } from 'lucide-react';
import type { ShoeGiveaway } from '@/lib/market/giveaway';

export function Giveaway({ campaign }: { campaign: ShoeGiveaway | null }) {
  return (
    <section className="gm-giveaway">
      <div className="gm-prize">
        <Link className="gm-brand" href="/market">
          <Image src="/logos/guild-mark.png" width={38} height={38} alt="" priority />
          Guild Market
        </Link>
        {campaign ? (
          <>
            <div className="gm-prize-photo">
              <Image src={campaign.photo} alt={campaign.prize} fill priority unoptimized />
            </div>
            <div className="gm-prize-copy">
              <p className="gm-kicker">Wrestling shoe giveaway</p>
              <h1>Win this pair.</h1>
              <p className="gm-prize-name">{campaign.prize}</p>
              <p>Enter by <time dateTime={campaign.endsAt}>{new Intl.DateTimeFormat('en-US', {
                timeZone: 'America/New_York', month: 'short', day: 'numeric',
                hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
              }).format(new Date(campaign.endsAt))}</time></p>
              <a className="gm-enter" href="/market/giveaway/enter" rel="noreferrer">
                Enter on Instagram <ArrowUpRight size={21} />
              </a>
              <p>Follow the instructions in the official post to enter.</p>
              <p>No purchase needed. Never pay to claim a prize.</p>
            </div>
          </>
        ) : (
          <div className="gm-prize-copy">
            <h1>No open giveaway.</h1>
            <p>Check back here for the next pair.</p>
          </div>
        )}
        <Link className="gm-browse" href="/market">Browse wrestling shoes →</Link>
      </div>
    </section>
  );
}
