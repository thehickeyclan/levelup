// Shared by the Expo and web storefronts. A story is a view of existing product photos.
// It never creates a second post, profile, social graph or visibility setting.
export type StoryShoe = {
  id: string;
  brand?: string | null;
  model?: string | null;
  listing_type?: string | null;
  price_cents: number | null;
  accepts_offers?: boolean | null;
  open_to_trade?: boolean | null;
  size?: number | null;
  available_sizes?: number[];
  condition?: string | null;
  wear_state?: string | null;
  rarity?: string | null;
  primary_image_url?: string | null;
  story_images?: string[];
  status?: string | null;
  created_at?: string;
};
export type Reel<T extends StoryShoe = StoryShoe> = { key: string; label: string; pairs: T[]; cover?: string };
export const canBuy = (p: StoryShoe) => p.listing_type === 'sell' && (p.price_cents ?? 0) > 0;
export const canTrade = (p: Pick<StoryShoe, 'listing_type' | 'open_to_trade'>) =>
  p.listing_type === 'trade' || (p.listing_type === 'sell' && p.open_to_trade === true);
export const isCollection = (p: StoryShoe) => p.listing_type === 'collection' || p.listing_type === 'vault';
export const takesOffers = (p: StoryShoe) =>
  p.listing_type === 'vault' ||
  (isCollection(p) && p.accepts_offers !== false) ||
  (p.listing_type === 'sell' && (p.price_cents === null || (canBuy(p) && p.accepts_offers !== false)));
export const isRare = (p: StoryShoe) => p.rarity === 'rare' || p.rarity === 'grail';
export function dollars(n: number) {
  return '$' + (n / 100).toFixed(n % 100 ? 2 : 0);
}
export function pairLabel(p: StoryShoe) {
  return canBuy(p) ? dollars(p.price_cents!) : offerLabel(p);
}
export function offerLabel(p: StoryShoe) {
  if (canBuy(p)) return canTrade(p) ? 'Sale or trade' : 'For sale';
  if (canTrade(p)) return takesOffers(p) ? 'Offers or trades' : 'For trade';
  return takesOffers(p) ? 'Open to offers' : 'Showcase';
}
export function shoeName(p: StoryShoe) {
  // Use product fields only. Exclude social handles, links and phone numbers from story text.
  const clean = (s?: string | null) =>
    s && !/@|https?:|www\.|(?:\d[ .()+-]*){7,}|\.(com|net|org)\b/i.test(s) ? s.trim().slice(0, 56) : '';
  const brand = clean(p.brand),
    model = clean(p.model);
  return (
    (brand && model.toLowerCase().startsWith(brand.toLowerCase() + ' ')
      ? model
      : [brand, model].filter(Boolean).join(' ')) || 'Wrestling shoes'
  );
}
export function sizeLabel(p: StoryShoe) {
  if (p.available_sizes && p.available_sizes.length > 1) return 'US M ' + p.available_sizes.join(', ');
  const size = Number(p.size);
  return size > 0 && Number.isFinite(size) ? size + 'M / ' + (size + 1.5) + 'W' : 'See sizes';
}
export function wearLabel(p: StoryShoe) {
  if (p.wear_state === 'bnib') return 'New in box';
  if (p.wear_state === 'new_no_box') return 'New, no box';
  return (
    (
      { new: 'New', like_new: 'Like new', good: 'Good', fair: 'Fair', worn: 'Worn' } as Record<string, string>
    )[p.condition ?? ''] || 'See condition'
  );
}
export function photos(p: StoryShoe) {
  return [
    ...new Set([p.primary_image_url, ...(p.story_images ?? [])].filter((url): url is string => !!url)),
  ].slice(0, 6);
}

// Reviewed public photos, December 29. Never infer roles from upload position.
// Match both the existing cover and an exact side view within the same listing.
// Changes to the seller's cover or removal of the photo retire the exception.
const reviewed: Record<string, [string, string]> = {
  'a49f7751-2fcc-4331-8572-09df333b617b': [
    '45390140-5490-4f81-81a4-c5444fc10efe-clean.jpg',
    '164b3125-a803-4c05-b573-341584409dd3-clean.jpg',
  ],
  'e7e6c672-02c7-40a3-999e-edb38a511ffc': [
    '6350bf35-4b62-415e-8f98-183fb4e2839b-clean.jpg',
    '55b873f4-4cf1-459a-8c40-34462c1f901c-clean.jpg',
  ],
};

export function cardCover(pair: StoryShoe) {
  const shots = photos(pair);
  const match = reviewed[pair.id];
  if (!match || !shots[0]?.endsWith('/' + match[0])) return shots[0];
  return shots.find(url => url.endsWith('/' + match[1])) ?? shots[0];
}

export function storyReels<T extends StoryShoe>(rows: T[]): Reel<T>[] {
  const seen = new Set<string>();
  const shoes = [...rows]
    .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))
    .filter((p) => {
      if ((p.status != null && p.status !== 'active') || !photos(p).length || seen.has(p.id)) return false;
      seen.add(p.id);
      return true;
    });
  const groups: Reel<T>[] = [];
  const covers = new Set<string>();
  function add(key: string, label: string, test: (item: T) => boolean) {
    const pairs = shoes.filter(test).slice(0, 12);
    if (!pairs.length) return;
    const cover = pairs.findIndex((p) => !covers.has(cardCover(p).split('?')[0]));
    if (cover > 0 && key !== 'latest') pairs.unshift(...pairs.splice(cover, 1));
    if (
      groups.some(
        (g) =>
          g.pairs.length === pairs.length && g.pairs.every((item) => pairs.some((p) => p.id === item.id)),
      )
    )
      return;
    // Keep every distinct reel accessible even when it has no unique cover left.
    const image = cover < 0 ? undefined : cardCover(pairs[0]);
    if (image) covers.add(image.split('?')[0]);
    groups.push({ key, label, pairs, cover: image });
  }
  add('latest', 'Latest', () => true);
  add('trade', 'Trades', canTrade);
  add('buy', 'Buy now', canBuy);
  add('grails', 'Rare pairs', isRare);
  add('offers', 'Offers', takesOffers);
  add('budget', 'Under $100', (p) => canBuy(p) && p.price_cents! < 10000);
  add('collection', 'Collections', isCollection);
  for (const label of ['ASICS', 'Nike', 'adidas', 'RUDIS'])
    add(label, label, (p) => p.brand?.toLowerCase() === label.toLowerCase());
  return groups;
}
export type Cursor = { pair: number; photo: number };
export const start: Cursor = { pair: 0, photo: 0 };
// Taps step through photos. Swipes skip a whole pair. Never auto-advance or loop.
export function step(pairs: StoryShoe[], cursor: Cursor, dir: -1 | 1, skip = false): Cursor | null {
  const { pair, photo } = cursor;
  if (!pairs[pair]) return null;
  if (!skip && photo + dir >= 0 && photo + dir < photos(pairs[pair]).length)
    return { pair, photo: photo + dir };
  if (pair + dir < 0) return start;
  if (pair + dir >= pairs.length) return null;
  return {
    pair: pair + dir,
    photo: dir === -1 && !skip ? Math.max(0, photos(pairs[pair + dir]).length - 1) : 0,
  };
}
export const safetyTip =
  'Keep deals on The Guild. Never share your phone number, address or school in a message.';
export const photoTip =
  'Show the sides, soles, heels and size tags. Keep faces, school names, mail and addresses out of the shot.';
