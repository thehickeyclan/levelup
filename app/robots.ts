import type { MetadataRoute } from 'next';
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: [
        '/api/',
        '/admin',
        '/account',
        '/messages',
        '/checkout',
        '/market/my-listings',
        '/market/orders',
        '/market/offers',
        '/market/collect',
        '/market/checkout',
        '/market/trade/',
        '/market/listing/new',
        '/market/listing/*/edit',
        '/market/listing/*/offer',
        '/market/listing/*/checkout',
      ],
    },
    sitemap: 'https://www.wrestlingguild.com/sitemap.xml',
  };
}
