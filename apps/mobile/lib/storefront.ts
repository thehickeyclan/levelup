import { canBuy, canTrade, type StoryShoe } from './market-stories';

// Existing apps concatenate the three API groups. Keep those groups disjoint on
// the wire and derive overlapping tabs from one copy of each public pair.
export function storefrontTabs<T extends StoryShoe>(groups: { forSale: T[]; trading: T[]; collection: T[] }) {
  const all = [...groups.forSale, ...groups.trading, ...groups.collection];
  return { ...groups, all, trading: all.filter(canTrade) };
}

export function hybridLabel(item: StoryShoe) {
  if (item.listing_type !== 'sell' || !canTrade(item)) return null;
  return canBuy(item) ? 'Sale or trade' : 'Offers or trades';
}
