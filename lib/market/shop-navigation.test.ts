import { afterEach, expect, it, vi } from 'vitest';
import { cardCover, photos, storyReels } from '../../apps/mobile/lib/market-stories';
import { readBrowse, rememberBrowse } from './browse-return';

const first = '/45390140-5490-4f81-81a4-c5444fc10efe-clean.jpg';
const side = '/164b3125-a803-4c05-b573-341584409dd3-clean.jpg';
const pair = {
  id: 'a49f7751-2fcc-4331-8572-09df333b617b', primary_image_url: first, price_cents: 9500,
  listing_type: 'sell', story_images: [first, side],
};
it('only uses a reviewed side view in its own gallery while the original cover remains unchanged', () => {
  expect(cardCover(pair)).toBe(side);
  expect(photos(pair)).toEqual([first, side]);
  expect(cardCover({...pair, id: 'different'})).toBe(first);
  expect(cardCover({...pair, primary_image_url: 'new'})).toBe('new');
  expect(cardCover({...pair, story_images: [first]})).toBe(first);
});
it('retains distinct story groups without recycling cover URLs', () => {
  const reels = storyReels([pair, {...pair, id: 'second', listing_type:'trade', primary_image_url: side}]);
  expect(reels[0].cover).toBe(side);
  expect(reels.find(r => r.key === 'trade')?.pairs[0].id).toBe('second');
  const images = reels.map(r => r.cover).filter(Boolean);
  expect(new Set(images).size).toBe(images.length);
});
afterEach(() => vi.unstubAllGlobals());
it('remembers filter, sort, saved, pagination and scroll locally with limited lifetime', () => {
  let value = '';
  const query = '?type=buy&size=10&sort=latest&q=Combat+Speed';
  vi.stubGlobal('window', { location: {search: query}, scrollY: 1630, sessionStorage: {
    setItem: (_: string, s: string) => {value = s}, getItem: () => value,
  }});
  rememberBrowse('id', true, 78);
  expect(readBrowse()).toMatchObject({id:'id', query, saved:true, y:1630, loaded:78});
  value = JSON.stringify({...JSON.parse(value), time: 0});
  expect(readBrowse()).toBeNull();
  value = 'malformed';
  expect(readBrowse()).toBeNull();
});
