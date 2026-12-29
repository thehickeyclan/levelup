import type { Metadata } from 'next';

const url = 'https://www.wrestlingguild.com/market';
const title = 'Wrestling Shoes & Wrestling Sneakers | Guild Market';
const description = 'Shop wrestling shoes by brand, model and size. Compare photos and condition, make an offer or trade wrestling sneakers on Guild Market.';
const image = {
  url: url + '/guild-market-share-v1.jpg',
  alt: 'Guild Market — red Cronin Combat Speed, custom adidas Combat Speed 4 and blue ASICS EX-EO wrestling shoes',
};

// Keep filtered and shared Market links on one canonical page. Listing pages have their own previews.
export const marketMetadata = {
  title,
  description,
  alternates: { canonical: url },
  openGraph: {
    type: 'website',
    siteName: 'Guild Market',
    url,
    title,
    description,
    images: [{ ...image, width: 1200, height: 630, type: 'image/jpeg' }],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: [image],
  },
} satisfies Metadata;
