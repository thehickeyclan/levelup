import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTenantByDomain, resolveHostnameFromHeaders } from '@/config/tenants';
import { CoachesLanding } from '@/components/coaches/coaches-landing';
import { CoachesStickyCtaWrapper } from '@/components/coaches/coaches-sticky-cta-wrapper';

export const metadata = {
  title: 'Private Wrestling Lesson Scheduling for Coaches | The Guild',
  description:
    'Set your rates, publish your availability and share a booking link with wrestling families. Manage private lessons, partner sessions and small groups.',
  alternates: { canonical: 'https://www.wrestlingguild.com/coaches' },
};
export default async function CoachesPage() {
  const tenant = getTenantByDomain(resolveHostnameFromHeaders(await headers()));
  if (!tenant) notFound();
  return (
    <>
      <CoachesLanding tenant={tenant.slug} />
      <CoachesStickyCtaWrapper />
    </>
  );
}
