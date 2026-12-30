import type { Metadata } from 'next';
import Link from 'next/link';
import { listingSummary, listingGuideLinks } from '@/lib/market/public-catalog';
import { listingSearchFacts, productSchema } from '@/lib/market/search-pairs';
import ListingDetailClient from './listing-detail-client';

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const summary = await listingSummary((await params).id);
  if (!summary) return { title: 'Listing | Guild Market', robots: { index: false, follow: false } };
  const { pair, shipping, photo, color } = summary;
  const { title, description, imageAlt, url } = listingSearchFacts(pair, shipping, color);
  const images = photo ? [{ url: photo, alt: imageAlt }] : [];
  return {
    title,
    description,
    keywords: [], // Do not inherit coaching keywords on individual shoe pages.
    alternates: { canonical: url },
    openGraph: { siteName: 'Guild Market', type: 'website', url, title, description, images },
    twitter: { card: photo ? 'summary_large_image' : 'summary', title, description, images },
  };
}

export default async function ListingDetailPage({ params }: PageProps) {
  const summary = await listingSummary((await params).id);
  if (!summary) return <ListingDetailClient />;
  const { pair, shipping, photo, color } = summary;
  const { heading, details, availability, imageAlt } = listingSearchFacts(pair, shipping, color);
  const schema = productSchema(pair, photo);
  const product = schema ? { ...schema, name: heading } : null;
  const links = await listingGuideLinks(pair);
  return (
    <>
      {product && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(product).replace(/</g, '\\u003c') }}
        />
      )}
      <ListingDetailClient>
        <div className="gp-columns">
          {photo && (
            <div className="gp-media">
              <div className="gp-rail">
                <img src={photo} alt={imageAlt} fetchPriority="high" />
              </div>
            </div>
          )}
          <div className="gp-info">
            <h1>{heading}</h1>
            <p>{details}</p>
            <strong>{availability}</strong>
          </div>
        </div>
      </ListingDetailClient>
      {links.length > 0 && (
        <nav aria-label="More wrestling shoes" className="mx-auto max-w-5xl px-4 pb-24 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {links.map(({ path, name }) => (
            <Link key={path} href={path} prefetch={false} className="inline-flex min-h-11 items-center text-accent-light">
              Browse {name} wrestling shoes →
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
