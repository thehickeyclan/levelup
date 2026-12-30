// Default only for root entry or ordinary login; explicit links take precedence.
export const MARKET_HOME = '/(tabs)/market' as const;
export const COACH_HOME = '/(tabs)' as const;
export function homeFor(ready: boolean, signedIn: boolean, coachView: boolean) {
  return !ready ? null : signedIn && coachView ? COACH_HOME : MARKET_HOME;
}
export function coachMode(role: string | null, coachPreview: boolean, parentPreview: boolean, athletePreview: boolean) {
  return ((role === 'coach' || role === 'admin') && !parentPreview && !athletePreview) || coachPreview;
}
export function loginDestination<T>(resume: T | null, coachView: boolean) {
  return resume ?? (coachView ? COACH_HOME : MARKET_HOME);
}
