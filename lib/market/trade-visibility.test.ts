import { expect, it } from 'vitest';
import { dealOptions } from '../../apps/mobile/lib/market-guide';
import { canTrade } from '../../apps/mobile/lib/market-stories';
import { hybridLabel, storefrontTabs } from '../../apps/mobile/lib/storefront';
import { inVaultTab, vaultMode } from '../../apps/mobile/lib/vault';
import { listingAllowsTradeOffer, listingAllowsCashOffer } from './accepts-offers';
import { fetchSellerActiveInventory } from './seller-inventory';

const sale = {
  id: 'sale', status: 'active', listing_type: 'sell', open_to_trade: true, accepts_offers: true,
  price_cents: 20000, locked_buyer_id: null, tenant_slug: 'guild', seller_id: 'host',
};
const bid = { ...sale, id: 'bid', price_cents: null };
const swap = { ...bid, id: 'swap', listing_type: 'trade', open_to_trade: false };
const show = { ...bid, id: 'show', listing_type: 'collection', accepts_offers: false };
const fixed = { ...sale, id: 'fixed', accepts_offers: false };
const cash = { ...sale, id: 'cash', open_to_trade: false };

it.each([
  [sale, true, true, true, 'Make Offer'],
  [fixed, true, false, true, 'Trade'],
  [cash, true, true, false, 'Make Offer'],
  [bid, false, true, true, 'Make Offer'],
  [swap, false, false, true, 'Propose Trade'],
  [show, false, false, false, null],
  [{ ...show, accepts_offers: true }, false, true, false, 'Make Offer'],
] as const)('shares browse, web and native detail and server permissions for %j', (pair, buy, offers, trade, action) => {
  expect(dealOptions(pair)).toMatchObject({buy, cash: offers, trade, action});
  expect(canTrade(pair)).toBe(trade);
  expect(listingAllowsTradeOffer(pair)).toBe(trade);
  expect(listingAllowsCashOffer(pair)).toBe(offers);
  expect(inVaultTab(pair, 'trade')).toBe(trade);
  expect(inVaultTab(pair, 'sell')).toBe(buy);
  expect(inVaultTab(pair, 'offers')).toBe(offers);
});

it('keeps the original edit mode and excludes inactive pairs from seller trade filters', () => {
  expect(vaultMode(sale)).toBe('sell');
  expect(hybridLabel(sale)).toBe('Sale or trade');
  expect(hybridLabel(bid)).toBe('Offers or trades');
  for (const status of ['private', 'draft', 'sold', 'archived', 'traded']) {
    expect(inVaultTab({ ...sale, status }, 'trade')).toBe(false);
  }
});

it('respects public query boundaries and stock, overlaps tabs and retains one card per pair', async () => {
  let data: Record<string, unknown>[] = [
    sale, bid, swap, cash, show, { ...sale, id: 'other', seller_id: 'other' },
    { ...sale, id: 'outside', tenant_slug: 'other' },
    { ...sale, id: 'reserved', locked_buyer_id: 'buyer' },
    ...['private','draft','sold','archived','traded'].map(status => ({ ...sale, id: status, status })),
    { ...sale, id: 'empty', market_listing_sizes: [{quantity: 0}] },
    { ...sale, id: 'multi', market_listing_sizes: [{quantity: 0}, {quantity: 1}] },
  ];
  const query = {
    from(table: string) { expect(table).toBe('market_listings'); return this; },
    select(columns: string) {
      expect(columns).toContain('open_to_trade');
      expect(columns).toContain('market_listing_sizes(quantity)');
      return this;
    },
    eq(key: string, value: unknown) { data = data.filter(p => p[key] === value); return this; },
    is(key: string, value: null) { return this.eq(key, value); },
    order() { return this; },
    limit(n: number) { return {data: data.slice(0,n)}; },
  };
  const groups = await fetchSellerActiveInventory(query as never, 'host', 'guild');
  const tabs = storefrontTabs(groups);
  expect(tabs.all.map(p => p.id)).toEqual(['sale','bid','cash','multi','swap','show']);
  expect(tabs.trading.map(p => p.id)).toEqual(['sale','bid','multi','swap']);
  expect(tabs.forSale.filter(p => dealOptions(p).buy).map(p => p.id)).toEqual(['sale','cash','multi']);
  expect(groups.trading.map(p => p.id)).toEqual(['swap']);
});
