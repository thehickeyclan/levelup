import { type StoryShoe, canTrade, canBuy, takesOffers, pairLabel, shoeName } from './market-stories';
export type Choice = { brand: string; model: string; size: number; budget?: number; trade?: boolean };
export type RecordKind = 'want' | 'private' | 'pin' | 'size';
export type Entry = { id: string; kind: RecordKind; key: string; details: Choice };
export type Match = StoryShoe & { want: string; exchange?: string };
export type Cabinet = {
  entries: Entry[];
  matches: Match[];
  store: string;
  limited?: boolean;
  founding: boolean;
};
export const norm = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
export const validSize = (n: number) => Number.isFinite(n) && n >= 1 && n <= 22 && Number.isInteger(n * 2);
export function choice(raw: Partial<Choice>) {
  const brand = typeof raw.brand === 'string' ? raw.brand.trim() : '',
    model = typeof raw.model === 'string' ? raw.model.trim() : '';
  if (
    !norm(brand) ||
    !norm(model) ||
    [brand, model].some(
      (s) => s.length > 48 || !/^[-a-z0-9 .&'+/()]+$/i.test(s) || /\d{7}|www\.|\.com/i.test(s),
    ) ||
    !validSize(Number(raw.size))
  )
    throw Error('Enter a brand, model and US men’s size. Use half or whole sizes.');
  const budget = Number(raw.budget ?? 0);
  if (!Number.isSafeInteger(budget) || budget < 0 || budget > 1000000)
    throw Error('Enter a whole dollar budget or leave it blank.');
  return { brand, model, size: Number(raw.size), ...(budget ? { budget } : {}), trade: raw.trade === true };
}
export const keyOf = (p: Choice) => [norm(p.brand), norm(p.model), p.size].join(':');
export function match(w: Choice, p: StoryShoe) {
  if (p.status !== 'active' || (!canBuy(p) && !canTrade(p) && !takesOffers(p))) return false;
  if (w.budget && p.price_cents && p.price_cents > w.budget * 100) return false;
  return (
    norm(w.brand) === norm(p.brand || '') &&
    norm(w.model) === norm(p.model || '') &&
    (p.available_sizes ?? [Number(p.size)]).includes(w.size)
  );
}
export const safeShare = (items: Choice[]) =>
  items.map(
    ({ brand, model, size }) => shoeName({ brand, model, id: '', price_cents: null }) + ' · US M ' + size,
  );
export const shareText = (items: Choice[], url: string) =>
  ['MY MOST WANTED', ...safeShare(items), 'Have a pair? List it on Guild Market.', url].join('\n');
export function stockTerms(query: string) {
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim()
    .split(/ +/)
    .filter(Boolean)
    .slice(0, 8);
  const isSize = (s: string) => /^\d{1,2}(\.0|\.5)?m?$/.test(s) && validSize(parseFloat(s));
  // Only remove the size token and its marker. Model numbers can equal the shoe size.
  const marked = terms.findIndex((s, i) => i > 0 && terms[i - 1] === 'size' && isSize(s));
  const index =
    marked >= 0 ? marked : terms.findIndex((s) => isSize(s) && (terms.length === 1 || s.endsWith('m')));
  return {
    words: terms.filter((_, i) => i !== index && i !== marked - 1),
    size: index < 0 ? null : parseFloat(terms[index]),
  };
}
export function memberBadge(ids: string | undefined, id: string) {
  return (
    !!id &&
    !!ids
      ?.split(',')
      .map((x) => x.trim())
      .includes(id)
  );
}

// Keep fallbacks within this listing's gallery, already returned by /market/my.
export type FavoritePair = StoryShoe & {
  market_listing_images?: { public_url: string; display_order: number }[] | null;
};

export function favoritePhotos(pair: FavoritePair) {
  const gallery = [...(pair.market_listing_images ?? [])].sort((a, b) => a.display_order - b.display_order);
  const urls = [pair.primary_image_url, ...gallery.map(p => p.public_url)];
  return [...new Set(urls.filter((url): url is string => !!url?.trim()))];
}

export function favoriteLabel(pair: FavoritePair) {
  if (pair.status === 'active') return pairLabel(pair);
  if (pair.status === 'sold') return 'Sold';
  if (pair.status === 'traded') return 'Traded';
  return 'Unavailable';
}
