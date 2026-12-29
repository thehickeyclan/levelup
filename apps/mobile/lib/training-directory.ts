export type DirectoryCoach = {
  id: string;
  first_name: string;
  last_name: string;
  school: string | null;
  photo_url: string | null;
  average_rating: number | null;
  review_count: number | null;
  venues: { id: string; name: string; next: string | null }[];
  next: string | null;
};
export type Directory = { coaches: DirectoryCoach[]; scheduleKnown: boolean; locationsKnown: boolean };
export type SortBy = 'soonest' | 'name' | 'location';

// Group labels only in the public picker. Sessions still reference their actual facility.
export function directoryLocations(coaches: DirectoryCoach[]) {
  const groups = new Map<string, { name: string; ids: Set<string> }>();
  for (const { venues } of coaches) for (const venue of venues) {
    const name = venue.name.trim().replace(/\s+/g, ' ');
    const key = name.toLowerCase();
    const group = groups.get(key) ?? { name, ids: new Set<string>() };
    group.ids.add(venue.id);
    groups.set(key, group);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function directoryResults(coaches: DirectoryCoach[], search: string, location: string | ReadonlySet<string>, open: boolean, sort: SortBy) {
  const query = search.trim().toLowerCase();
  const atLocation = (id: string) => typeof location === 'string' ? location === id : location.has(id);
  const matches = coaches.flatMap(c => {
    const venue = c.venues.find(v => atLocation(v.id));
    if (location && !venue) return [];
    const byName = [c.first_name, c.last_name, c.school].join(' ').toLowerCase().includes(query);
    const venues = c.venues.filter(v => (!location || atLocation(v.id)) && (byName || v.name.toLowerCase().includes(query)));
    if (!byName && !venues.length) return [];
    const next = location || !byName ? venues.reduce<string | null>((best, v) =>
      v.next && (!best || v.next < best) ? v.next : best, null) : c.next;
    return open && !next ? [] : [{ ...c, venues, next }];
  });
  return matches.sort((a, b) => {
    const name = (a.last_name + a.first_name).localeCompare(b.last_name + b.first_name);
    if (sort === 'location') return (a.venues[0]?.name ?? '\uffff').localeCompare(b.venues[0]?.name ?? '\uffff') || name;
    if (sort === 'name') return name;
    return (a.next ?? '9999').localeCompare(b.next ?? '9999') || name;
  });
}

export function sessionsPath(coach: DirectoryCoach) {
  const venue = coach.venues.find(v => v.next && v.next === coach.next);
  return '/training?tab=sessions&coach=' + encodeURIComponent(coach.id) +
    (venue ? '&location=' + encodeURIComponent(venue.id) : '');
}
