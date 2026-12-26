import { Giveaway } from '@/components/market/giveaway';
import { activeGiveaway } from '@/lib/market/giveaway';

export const dynamic = 'force-dynamic';

export function generateMetadata() {
  const campaign = activeGiveaway();
  const title = 'Wrestling Shoe Giveaway | Guild Market';
  const description = campaign
    ? 'Win a pair of ' + campaign.prize + '. See the official Instagram post for rules and entry details.'
    : 'Explore wrestling shoes on Guild Market.';
  const images = [campaign?.photo ?? '/logos/guild-mark.png'];
  return {
    title, description,
    robots: { index: false, follow: true },
    openGraph: { title, description, images, url: '/market/giveaway' },
    twitter: { card: 'summary_large_image' as const, title, description, images },
  };
}

export default function GiveawayPage() {
  return <Giveaway campaign={activeGiveaway()} />;
}
