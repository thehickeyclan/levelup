import { Redirect } from 'expo-router';
import { LaunchMark } from '@/components/launch-mark';
import { useAuth } from '@/lib/auth';
import { homeFor } from '@/lib/entry-route';

export default function Index() {
  const { session, loading, isCoachView } = useAuth();
  const home = homeFor(!loading, !!session, isCoachView);
  return home ? <Redirect href={home} /> : <LaunchMark />;
}
