import { join } from 'node:path';
import sharp from 'sharp';
import { expect, it } from 'vitest';
import { marketMetadata as page } from './share-metadata';

it('publishes one canonical Market link and the same real, full-size card on Facebook and X', async () => {
  const canonical = 'https://www.wrestlingguild.com/market';
  const image = page.openGraph.images[0];
  expect(page.alternates.canonical).toBe(canonical);
  expect(page.openGraph.url).toBe(canonical);
  expect(page.openGraph.siteName).toBe('Guild Market');
  expect(page.twitter.card).toBe('summary_large_image');
  for (const card of [page.openGraph, page.twitter]) {
    expect(card.title).toBe(page.title);
    expect(card.description).toBe(page.description);
    expect(card.images).toMatchObject([{ url: image.url, alt: image.alt }]);
  }
  expect(image.url).toMatch(/^https:\/\/www\.wrestlingguild\.com\/market\/[\w-]+\.jpg$/);
  expect(image).toMatchObject({ width: 1200, height: 630, type: 'image/jpeg' });
  const file = join(process.cwd(), 'public', new URL(image.url).pathname);
  expect(await sharp(file).metadata()).toMatchObject({ width: 1200, height: 630, format: 'jpeg' });
});
