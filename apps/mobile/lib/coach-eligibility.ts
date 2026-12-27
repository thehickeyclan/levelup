/**
 * Access-first lane, fail-closed:
 * - status 'pending' is bookable by direct link —
 *   that is the access-first launch lane for a brand-new coach.
 * - status 'active' or legacy null is bookable only while `active` (the
 *   directory/liveness flag) is true — so a coach an admin turned off, or a
 *   deleted/anonymized account (anonymizer sets active=false), stays dead.
 * - 'rejected', 'suspended', and any unknown status are never bookable.
 */
export function coachIsBookable(
  coach: { status?: string | null; active?: boolean | null } | null | undefined
): boolean {
  if (!coach) return false;
  const status = coach.status ?? null;
  if (status === 'pending') return true;
  if (status === 'active' || status === null) return coach.active === true;
  return false;
}
