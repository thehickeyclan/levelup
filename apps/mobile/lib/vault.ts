import {NEW_SALE_MINIMUM_CENTS} from './market-fees';
import { canTrade, dollars, type StoryShoe } from './market-stories';

export const vaultChoices = [
  { id: 'sell', label: 'Sell', hint: 'Set a price.' },
  { id: 'trade', label: 'Trade', hint: 'Swap for another pair.' },
  { id: 'offers', label: 'Accept offers', hint: 'Get bids without a price.' },
  { id: 'vault', label: 'Vault', hint: 'Show only. No offers.' },
] as const;
export type VaultMode = (typeof vaultChoices)[number]['id'];
export type VaultPair = Pick<
  StoryShoe,
  'listing_type' | 'price_cents' | 'accepts_offers' | 'open_to_trade'
>;
export function vaultMode(pair: VaultPair): VaultMode {
  if (pair.listing_type === 'trade' || pair.listing_type === 'trade_only') return 'trade';
  if (pair.listing_type === 'sell' && (pair.price_cents ?? 0) > 0) return 'sell';
  // Legacy vault listings accept offers. Preserve that until the owner explicitly changes it.
  if (pair.listing_type === 'vault' || pair.listing_type === 'sell' || pair.accepts_offers !== false)
    return 'offers';
  return 'vault';
}
// An edit mode is exclusive. Discovery filters can overlap without changing that mode.
export function inVaultTab(pair: VaultPair & { status?: string | null }, tab: VaultMode) {
  if (pair.status !== 'active') return false;
  if (tab === 'trade' && canTrade(pair)) return true;
  if (tab === 'offers' && vaultMode(pair) === 'sell') return pair.accepts_offers !== false;
  return vaultMode(pair) === tab;
}
export function vaultLabel(pair: VaultPair) {
  switch (vaultMode(pair)) {
    case 'sell':
      return (canTrade(pair) ? 'Sale or trade · ' : 'For sale · ') + dollars(pair.price_cents!);
    case 'trade':
      return 'Trade';
    case 'offers':
      return canTrade(pair) ? 'Offers or trades' : 'Open to offers';
    case 'vault':
      return 'Vault';
  }
}
export function vaultSettings(mode: VaultMode, offers = false, trades = false) {
  const listing_type = mode === 'offers' || mode === 'vault' ? 'collection' : mode;
  return {
    listing_type,
    accepts_offers: mode === 'offers' || (mode === 'sell' && offers),
    open_to_trade: mode === 'sell' && trades,
  } as const;
}
export function postageCents(value: string) {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d{1,2})?$/.test(trimmed)) return null;
  const cents = Math.round(Number(trimmed) * 100);
  return cents >= 0 && Number.isSafeInteger(cents) && cents <= 2147483647 ? cents : null;
}
export function saleCents(value: string) {
  const amount = postageCents(value);
  return amount != null && amount >= 100 ? amount : null;
}
export function vaultPatch(
  mode: VaultMode,
  price: string,
  offers: boolean,
  trades: boolean,
  current: VaultPair,
) {
  const cents = mode === 'sell' ? saleCents(price) : null;
  if (mode === 'sell' && !cents) throw new Error('Enter a price of at least $1.');
  if(mode==='sell'&&(cents??0)<NEW_SALE_MINIMUM_CENTS&&!(current.listing_type==='sell'&&current.price_cents===cents))throw Error('Enter a shoe price of at least $25.');
  return {
    ...vaultSettings(mode, offers, trades),
    price_cents: cents,
    // Preserve the existing shipping amount when editing a sale.
    ...(mode === 'sell' && current.listing_type !== 'sell'
      ? { shipping_cents: 1000 }
      : mode === 'vault' || mode === 'offers'
        ? { shipping_cents: 0 }
        : {}),
  };
}
export type VaultPatch = ReturnType<typeof vaultPatch>;
export function verifyVaultSave(saved: VaultPair | undefined, patch: VaultPatch) {
  if (
    !saved ||
    saved.listing_type !== patch.listing_type ||
    saved.price_cents !== patch.price_cents ||
    saved.accepts_offers !== patch.accepts_offers ||
    saved.open_to_trade !== patch.open_to_trade
  ) {
    throw new Error('Could not confirm these settings. Refresh before sharing.');
  }
}
export const storyPath = (id: string) =>
  '/api/market/listings/' + encodeURIComponent(id) + '/share-image?format=story';
export const pairPath = (id: string) => '/market/listing/' + encodeURIComponent(id);
