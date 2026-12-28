import { coachIsBookable } from '@/lib/server-booking-coach';
import { redirect } from 'next/navigation';
import { headers } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { getTenantByDomain } from '@/config/tenants';
import { Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export const dynamic = 'force-dynamic';

export default async function CoachPendingPage() {
  const headersList = await headers();
  const host = headersList.get('host') || '';
  const tenant = getTenantByDomain(host);
  if (!tenant) redirect('/404');

  const supabase = await createClient(tenant.slug);
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: userData } = await supabase.from('users').select('role').eq('id', user.id).single();

  if (userData?.role !== 'coach') {
    redirect('/dashboard');
  }

  const { data: athlete } = await supabase
    .from('athletes')
    .select('status, active, first_name, rejected_reason, coach_welcome_seen_at')
    .eq('id', user.id)
    .single();

  if (coachIsBookable(athlete)) {
    if (!athlete?.coach_welcome_seen_at) {
      redirect('/coach-welcome');
    }
    redirect('/athlete-dashboard');
  }

  return (
    <div className="container mx-auto px-4 py-16 flex items-center justify-center min-h-screen">
      <Card className="w-full max-w-md text-center">
        <CardHeader>
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-4">
            <Mail className="h-8 w-8 text-destructive" />
          </div>
          <CardTitle className="font-serif text-destructive">Account unavailable</CardTitle>
          <CardDescription>
            Contact support about your account.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {athlete?.rejected_reason && (
            <div className="p-4 bg-muted rounded-lg text-left">
              <p className="text-sm font-medium mb-1">Reason:</p>
              <p className="text-sm text-muted-foreground">{athlete.rejected_reason}</p>
            </div>
          )}
          <p className="text-sm text-muted-foreground">
            If you believe this was an error or have questions, please contact us.
          </p>
          <Button asChild variant="outline">
            <a href="mailto:support@thewrestlingguild.com">Contact Support</a>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
