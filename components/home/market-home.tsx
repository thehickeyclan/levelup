import { fetchLandingContent } from '@/lib/home/fetch-home-reviews';
import type { CoachPreview } from '@/lib/home/coach-preview';
import { GuildHomeContent } from './guild-home-content';

export async function MarketHome({ tenant, preview, guest }: { tenant: string; preview?: Promise<CoachPreview>; guest?: boolean }) {
  const [{ shoes }, training] = await Promise.all([fetchLandingContent(tenant, true), preview]);
  return <GuildHomeContent shoes={shoes} training={training ?? { coaches: [], total: null }} />;
}
