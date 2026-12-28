import type { SupabaseClient } from '@supabase/supabase-js';

export type CoachPreview = {
  coaches: {
    id: string;
    first_name: string;
    last_name: string;
    school: string | null;
    photo_url: string | null;
  }[];
  total: number | null;
};

export const previewSize = 3;

// Same user-scoped public data as Training. Count active coaches, not open slots.
export async function coachPreview(client: SupabaseClient): Promise<CoachPreview> {
  try {
    const { data, count, error } = await client.from('athletes')
      .select('id, first_name, last_name, school, photo_url', { count: 'exact' })
      .eq('active', true)
      .order('review_count', { ascending: false, nullsFirst: false })
      .order('id')
      .limit(previewSize);
    if (!error && data) return { coaches: data, total: count };
  } catch {
    // A directory outage must not take down Market.
  }
  return { coaches: [], total: null };
}
