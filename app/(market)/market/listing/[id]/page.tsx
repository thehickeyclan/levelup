import { shoeName, dollars } from '@/apps/mobile/lib/market-stories';
import { vaultLabel } from '@/apps/mobile/lib/vault';
import ListingDetailClient from './listing-detail-client';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getTenantByDomain, resolveHostnameFromHeaders } from '@/config/tenants';
import { createAdminClient } from '@/lib/supabase/admin';
import { primaryListingImageUrl, type MarketListingImageRow } from '@/lib/market/listing-images';
import { resolveSiteBaseUrl, siteShareImageMetadata } from '@/lib/site-metadata';

type PageProps = {
  params: Promise<{ id: string }>;
};

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params;
  const headersList = await headers();
  const host = resolveHostnameFromHeaders(headersList);
  const tenant = getTenantByDomain(host);
  const productName = tenant?.productName ?? 'The Guild';
  const baseUrl = resolveSiteBaseUrl(host);
  const fallbackLogo = tenant?.logo ?? '/logos/guild-mark.png';

  if (!tenant) {
    return {
      title: `Guild Market listing | ${productName}`,
      ...siteShareImageMetadata(productName, fallbackLogo),
    };
  }

  const admin = createAdminClient(tenant.slug);
  const { data: listing } = await admin
    .from('market_listings')
    .select(
      'id, brand, model, price_cents, listing_type, accepts_offers, status'
    )
    .eq('tenant_slug', tenant.slug)
    .in('status', ['active', 'sold', 'traded'])
    .eq('id', id)
    .maybeSingle();

  if (!listing) {
    return {
      title: `Guild Market listing | ${productName}`,
      ...siteShareImageMetadata(productName, fallbackLogo),
    };
  }

  const { data: imageRows } = await admin
    .from('market_listing_images')
    .select('public_url, clean_public_url, use_clean, display_order')
    .eq('listing_id', id)
    .order('display_order', { ascending: true })
    .order('created_at', { ascending: true });
  const primaryImageUrl = primaryListingImageUrl((imageRows as MarketListingImageRow[] | null) ?? []);
  const shareImageUrl = primaryImageUrl
    ? new URL(primaryImageUrl, baseUrl).toString()
    : `${baseUrl}/api/market/listings/${id}/share-image`;
  const titleBase = shoeName(listing);
  const title = listing.status === 'active' && listing.listing_type === 'sell' && listing.price_cents > 0
    ? `${titleBase} — ${dollars(listing.price_cents)}` : titleBase;
  const status = listing.status === 'active' ? vaultLabel(listing) : listing.status;
  const description = `${status} · View this pair on Guild Market.`;
  const canonicalUrl = `${baseUrl}/market/listing/${id}`;

  return {
    title: `${title} | Guild Market`,
    description,
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      siteName: productName,
      type: 'website',
      url: canonicalUrl,
      title,
      description,
      images: [
        {
          url: shareImageUrl,
          alt: titleBase,
          width: 1200,
          height: 1200,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description,
      images: [shareImageUrl],
    },
  };
}

export default function ListingDetailPage() {
  return <ListingDetailClient />;
}
