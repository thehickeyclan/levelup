import { fetchStorefront } from '@/lib/home/fetch-storefront';
import type { CoachPreview } from '@/lib/home/coach-preview';
import { GuildHomeContent } from './guild-home-content';

export async function MarketHome({ tenant, preview, guest }: { tenant: string; preview?: Promise<CoachPreview>; guest?: boolean }) {
  const [store, training] = await Promise.all([fetchStorefront(tenant), preview]);
  return <GuildHomeContent store={store} training={training ?? { coaches: [], total: null }} />;
}
