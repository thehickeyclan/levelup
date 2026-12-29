import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { getTenantByDomain, resolveHostnameFromHeaders } from '@/config/tenants';
import { CoachesLanding } from '@/components/coaches/coaches-landing';

export const metadata = {
  title: 'Wrestling Coaching Software for Private Lessons | The Guild',
  description:
    'Run your wrestling coaching business in one place. Share a booking link, schedule private lessons, manage your roster and track payments.',
  alternates: { canonical: 'https://www.wrestlingguild.com/coaches' },
};
export default async function CoachesPage() {
  const tenant = getTenantByDomain(resolveHostnameFromHeaders(await headers()));
  if (!tenant) notFound();
  return <CoachesLanding tenant={tenant.slug} />;
}
