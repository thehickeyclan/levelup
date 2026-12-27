import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getTenantByDomain, resolveHostnameFromHeaders } from '@/config/tenants';
import { createClient } from '@/lib/supabase/server';
import { CoachesLanding } from '@/components/coaches/coaches-landing';
import { CoachesStickyCtaWrapper } from '@/components/coaches/coaches-sticky-cta-wrapper';

export const metadata = {
  title: 'Wrestling Coaching Software and Private Lessons | The Wrestling Guild',
  description:
    'Manage your wrestling coaching business on iPhone. Share a booking link, run private lessons and small groups, find training or shop Guild Market.',
  alternates: { canonical: 'https://www.wrestlingguild.com/' },
};
export default async function HomePage({ searchParams }: { searchParams: Promise<{ table?: string }> }) {
  const { table } = await searchParams;
  if (table === 'partner' || table === 'group') redirect('/training?tab=sessions&type=' + table);
  const tenant = getTenantByDomain(resolveHostnameFromHeaders(await headers()));
  if (!tenant) return null;
  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) {
    const { data: userData } = await supabase.from('users').select('role').eq('id', user.id).single();
    if (userData?.role === 'coach') {
      redirect('/athlete-dashboard');
    }
  }

  return (
    <>
      <CoachesLanding tenant={tenant.slug} home />
      <CoachesStickyCtaWrapper />
    </>
  );
}
