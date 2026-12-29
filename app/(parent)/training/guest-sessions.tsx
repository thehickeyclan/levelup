import { publishedSession } from '@/lib/home/public-directory';
import type { SupabaseClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { APP_TIMEZONE } from '@/lib/format-date';
import { isSessionInProgressOrUpcoming, sessionListQueryLowerBoundIso } from '@/lib/sessions';
import { FindTrainingClient } from '../find-training/find-training-client';

type Filters = { date?: string; time?: string; coach?: string; location?: string; type?: string };

// The public schedule needs a seat count, never the names or IDs on the roster.
export async function GuestSessions({ client, filters }: { client: SupabaseClient; filters: Filters }) {
  const date = filters.date?.split('T')[0] || '';
  const day = /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) ? date : '';
  const start = day ? fromZonedTime(day + 'T00:00:00', APP_TIMEZONE).toISOString() : sessionListQueryLowerBoundIso();
  const end = day ? fromZonedTime(day + 'T23:59:59.999', APP_TIMEZONE).toISOString() : new Date(Date.now() + 14 * 86400000).toISOString();
  let query = client.from('sessions').select(`
    id, parent_id, scheduled_datetime, status, session_type, session_mode, join_policy, focus_area,
    max_participants, total_price, price_per_participant, duration_minutes, athlete_id, facility_id,
    athletes:athlete_id!inner(id, first_name, last_name, school, photo_url, average_rating, review_count),
    facilities:facility_id(id, name, address), seats:session_participants(count), paid:session_participants(count)
  `).eq('paid.paid', true).eq('status', 'scheduled').eq('join_policy', 'public').eq('athletes.active', true)
    .gte('scheduled_datetime', start).lte('scheduled_datetime', end)
    .order('scheduled_datetime').order('id').limit(200);
  if (filters.location && filters.location !== 'all') query = query.eq('facility_id', filters.location);
  if (filters.coach && filters.coach !== 'all') query = query.eq('athlete_id', filters.coach);
  const { data, error } = await query;
  const rows = (data ?? []).filter(row => publishedSession(row) && isSessionInProgressOrUpcoming(row));
  const sessions = rows
    .filter(row => {
      if (filters.coach && filters.coach !== 'all' && row.athlete_id !== filters.coach) return false;
      const hour = toZonedTime(row.scheduled_datetime, APP_TIMEZONE).getHours();
      if (filters.time === 'morning') return hour >= 6 && hour < 12;
      if (filters.time === 'afternoon') return hour >= 12 && hour < 17;
      if (filters.time === 'evening') return hour >= 17 && hour < 21;
      return true;
    })
    .map(({ seats, paid, parent_id, athletes, facilities, ...row }) => ({
      ...row, current_participants: seats?.[0]?.count ?? 0,
      athletes: Array.isArray(athletes) ? athletes[0] : athletes,
      facilities: Array.isArray(facilities) ? facilities[0] : facilities,
    }));
  const coaches = rows.flatMap(row => row.athletes ?? []);
  const locations = rows.flatMap(row => row.facilities ?? []);
  return (
    <section className="mx-auto max-w-6xl px-4 py-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-serif text-2xl font-bold">Open sessions</h1>
        <Link href="/training" className="inline-flex min-h-11 items-center text-sm font-bold text-accent-light">Find a coach</Link>
      </div>
      {error ? <p role="status">Sessions couldn’t load. <a className="underline" href="/training?tab=sessions">Try again</a></p> : (
        <FindTrainingClient
          guest
          facilities={Array.from(new Map(locations.map(l => [l.id, l])).values())}
          coaches={Array.from(new Map(coaches.map(c => [c.id, c])).values())}
          initialSessions={sessions}
          initialDate={day}
          initialTime={filters.time ?? 'any'}
          initialLocation={filters.location ?? 'all'}
          initialCoach={filters.coach ?? 'all'}
          initialSessionType={filters.type ?? 'all'}
          searchBasePath="/training"
          defaultRangeLabel="Next 14 days"
        />
      )}
    </section>
  );
}
