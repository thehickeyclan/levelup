import type { SupabaseClient } from '@supabase/supabase-js';
import type { Directory, DirectoryCoach } from '@/apps/mobile/lib/training-directory';
import { isSessionOpenForParentBrowse } from '@/lib/sessions';
import { isBookingCheckoutShellSession } from '@/lib/session-checkout-shell';

type Slot = {
  athlete_id: string; facility_id: string | null; scheduled_datetime: string;
  status: string; join_policy: string; max_participants: number | null;
  parent_id: string | null; seats: { count: number }[]; paid: { count: number }[];
};

// Only aggregate counts enter this server-side check. Never serialize payer or participant data.
export function publishedSession(row: Slot) {
  return row.status === 'scheduled' && row.join_policy === 'public' &&
    !isBookingCheckoutShellSession({ status: row.status, parent_id: row.parent_id, athlete_id: row.athlete_id,
      session_participants: [{ paid: (row.paid?.[0]?.count ?? 0) > 0 }] });
}

export function openSlots(rows: Slot[], now: number) {
  return rows.filter(row => publishedSession(row) && Date.parse(row.scheduled_datetime) > now &&
    Date.parse(row.scheduled_datetime) <= now + 14 * 86400000 &&
    row.max_participants != null && row.max_participants > 0 && row.seats?.[0]?.count != null &&
    isSessionOpenForParentBrowse({ max_participants: row.max_participants, current_participants: row.seats[0].count }));
}

export async function publicDirectory(publicClient: SupabaseClient, admin: SupabaseClient): Promise<Directory> {
  const now = Date.now();
  const coaches: DirectoryCoach[] = [];
  let scheduleKnown = true;
  let locationsKnown = true;
  for (let at = 0; ; at += 80) {
    const { data, error } = await publicClient.from('athletes')
      .select('id, first_name, last_name, school, photo_url, average_rating, review_count, facility_id, secondary_facility_id')
      .eq('active', true).order('id').range(at, at + 79);
    if (error || !data) throw new Error('Coaches unavailable');
    if (!data.length) break;
    const ids = data.map(c => c.id);
    const [links, sessions] = await Promise.all([
      admin.from('coach_facilities').select('coach_id, facility_id').in('coach_id', ids).limit(1000),
      admin.from('sessions').select('id, athlete_id, facility_id, scheduled_datetime, parent_id, status, join_policy, max_participants, seats:session_participants(count), paid:session_participants(count)')
        .in('athlete_id', ids).eq('status', 'scheduled').eq('join_policy', 'public').eq('paid.paid', true)
        .gt('scheduled_datetime', new Date(now).toISOString())
        .lte('scheduled_datetime', new Date(now + 14 * 86400000).toISOString())
        .order('scheduled_datetime').order('id').limit(1000),
    ]);
    if (sessions.error || sessions.data?.length === 1000) scheduleKnown = false;
    if (links.error || links.data?.length === 1000) locationsKnown = false;
    const available = openSlots(sessions.data ?? [], now);
    const venueIds = [...new Set([...data.flatMap(c => [c.facility_id, c.secondary_facility_id]),
      ...(links.data ?? []).map(l => l.facility_id), ...available.map(s => s.facility_id)].filter(Boolean))];
    const names = new Map<string, string>();
    for (let i = 0; i < venueIds.length; i += 80) {
      const venues = await publicClient.from('facilities').select('id, name').in('id', venueIds.slice(i, i + 80));
      if (venues.error) locationsKnown = false;
      for (const v of venues.data ?? []) if (v.name) names.set(v.id, v.name);
    }
    for (const c of data) {
      const slots = available.filter(s => s.athlete_id === c.id);
      const locations = new Set([c.facility_id, c.secondary_facility_id,
        ...(links.data ?? []).filter(l => l.coach_id === c.id).map(l => l.facility_id),
        ...slots.map(s => s.facility_id)]);
      const venues = [...locations].flatMap(id => {
        const name = names.get(id);
        return name ? [{ id, name, next: slots.find(s => s.facility_id === id)?.scheduled_datetime ?? null }] : [];
      }).sort((a, b) => a.name.localeCompare(b.name));
      coaches.push({ id: c.id, first_name: c.first_name, last_name: c.last_name, school: c.school,
        photo_url: c.photo_url, average_rating: c.average_rating, review_count: c.review_count,
        venues, next: slots[0]?.scheduled_datetime ?? null });
    }
    if (data.length < 80) break;
  }
  return { coaches, scheduleKnown, locationsKnown };
}
