import type { Metadata } from 'next';
import { listingSummary } from '@/lib/market/public-catalog';
import { pairFacts, productSchema } from '@/lib/market/search-pairs';
import ListingDetailClient from './listing-detail-client';

type PageProps = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const summary = await listingSummary((await params).id);
  if (!summary) return { title: 'Listing | Guild Market', robots: { index: false, follow: false } };
  const { pair, shipping, photo } = summary;
  const { heading, details, availability, url } = pairFacts(pair, shipping);
  const title = heading + ' | Guild Market';
  const description = [heading, details, availability].join(' · ');
  const images = photo ? [{ url: photo, alt: heading }] : [];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { siteName: 'Guild Market', type: 'website', url, title, description, images },
    twitter: { card: photo ? 'summary_large_image' : 'summary', title, description, images },
  };
}

export default async function ListingDetailPage({ params }: PageProps) {
  const summary = await listingSummary((await params).id);
  if (!summary) return <ListingDetailClient />;
  const { pair, shipping, photo } = summary;
  const { heading, details, availability } = pairFacts(pair, shipping);
  const product = productSchema(pair, photo);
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
                <img src={photo} alt={heading} fetchPriority="high" />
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
    </>
  );
}
