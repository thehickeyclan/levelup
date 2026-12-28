import { fetchHomeShoes } from './home-shoes';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAdminClientIfAvailable } from '@/lib/supabase/admin';

export type HomeReview = {
  id: string;
  coachId: string;
  rating: number;
  comment: string;
  coachFirstName: string;
  coachLastName: string;
  coachPhoto: string | null;
  coachSchool: string;
};

export type HomeReviewStats = {
  sessionCount: number;
  coachCount: number;
};

async function fetchHomeReviews(admin: SupabaseClient, limit: number): Promise<HomeReview[]> {
  const { data: reviews, error } = await admin
    .from('reviews_anonymous')
    .select('id, athlete_id, rating, comment, created_at')
    .gte('rating', 4)
    .not('comment', 'is', null)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error || !reviews?.length) return [];

  const filtered = reviews.filter((r) => typeof r.comment === 'string' && r.comment.trim().length > 50);
  if (!filtered.length) return [];

  const athleteIds = [...new Set(filtered.map((r) => r.athlete_id as string))];
  const { data: athletes } = await admin
    .from('athletes')
    .select('id, first_name, last_name, photo_url, school')
    .in('id', athleteIds);

  const coachById = new Map(
    (athletes ?? []).map((a) => [
      a.id as string,
      {
        firstName: a.first_name as string,
        lastName: a.last_name as string,
        photo: (a.photo_url as string | null) ?? null,
        school: a.school as string,
      },
    ]),
  );

  return filtered.slice(0, limit).map((r) => {
    const coach = coachById.get(r.athlete_id as string);
    return {
      id: r.id as string,
      coachId: r.athlete_id as string,
      rating: r.rating as number,
      comment: (r.comment as string).trim(),
      coachFirstName: coach?.firstName ?? 'Coach',
      coachLastName: coach?.lastName ?? '',
      coachPhoto: coach?.photo ?? null,
      coachSchool: coach?.school ?? '',
    };
  });
}

async function fetchHomeReviewStats(admin: SupabaseClient): Promise<HomeReviewStats> {
  const [sessionsRes, coachesRes] = await Promise.all([
    admin.from('sessions').select('id', { count: 'exact', head: true }).eq('status', 'completed'),
    admin.from('athletes').select('id', { count: 'exact', head: true }).eq('active', true),
  ]);
  return { sessionCount: sessionsRes.count ?? 0, coachCount: coachesRes.count ?? 0 };
}

export async function fetchLandingContent(tenantSlug: string, home: boolean) {
  const admin = createAdminClientIfAvailable(tenantSlug);
  const emptyStats = { sessionCount: 0, coachCount: 0 };
  if (!admin) return { reviews: [], stats: emptyStats, shoes: [] };
  if (home) return { reviews: [], stats: emptyStats, shoes: await fetchHomeShoes(admin, tenantSlug) };
  const [reviews, stats] = await Promise.all([
    fetchHomeReviews(admin, 5).catch(() => []),
    fetchHomeReviewStats(admin).catch(() => emptyStats),
  ]);
  return { reviews, stats, shoes: [] };
}
