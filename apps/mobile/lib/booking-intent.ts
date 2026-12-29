// Only resume a known in-app screen. Never take an arbitrary URL from a deep link.
export function coachReturn(value: unknown, intent: unknown) {
  if (typeof value !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(value)) return null;
  if (intent === 'request') return { pathname: '/request-session' as const, params: { coach: value } };
  if (intent === 'book') return { pathname: '/book/[athleteId]' as const, params: { athleteId: value } };
  return { pathname: '/coach/[id]' as const, params: { id: value } };
}
