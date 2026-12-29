import type { MetadataRoute } from 'next';
import { catalog } from '@/lib/market/public-catalog';
import { marketUrl, pairFacts } from '@/lib/market/search-pairs';

export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { pairs, groups } = await catalog();
  const site = new URL(marketUrl).origin;
  return [
    site + '/',
    marketUrl,
    site + '/training',
    site + '/coaches',
    marketUrl + '/help',
    ...groups.map((group) => group.url),
    ...pairs.map((pair) => pairFacts(pair).url),
  ].map((url) => ({ url }));
}
