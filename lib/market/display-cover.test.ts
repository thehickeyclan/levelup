import { expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { displayCover } from './display-cover';
import manifest from './display-covers.json';
import { storyImages } from './listing-images';

const sha = (b: string | Buffer) => createHash('sha256').update(b).digest('hex');

it('ships each reviewed PNG without changing its bytes', () => {
  for (const entry of Object.values(manifest)) {
    expect(sha(readFileSync('public/market-covers/' + entry.png + '.png'))).toBe(entry.png);
  }
});

it('retires a card crop when the listing, original or source photos change', async () => {
  const images = [0,1].map(i => ({id: 'photo'+i, public_url:'url'+i,display_order:i}));
  const row = { gallery: sha(JSON.stringify(images.map(i=>[i.id,i.display_order,i.public_url,null,false]))),png:'test' };
  const fixture: Record<string,typeof row> = manifest;
  fixture.pair = row;
  try {
    expect(await displayCover('guild','pair',[...images].reverse())).toBe('/market-covers/test.png');
    expect(storyImages(images)).toEqual(['url0','url1']);
    expect(await displayCover('other','pair',images)).toBeNull();
    expect(await displayCover('guild','other',images)).toBeNull();
    for(const changed of [images.slice(0,1),[{...images[0],id:'different'},images[1]],
      [images[0],{...images[1],public_url:'different'}],[images[0],{...images[1],display_order:-1}],
      [{...images[0],use_clean:true},images[1]]]){
      expect(await displayCover('guild','pair',changed)).toBeNull();
    }
  } finally { delete fixture.pair; }
});
