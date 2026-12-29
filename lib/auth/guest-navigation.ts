// Keep login and account creation on the same local return path, including
// existing invitation and checkout flows. Reject browser-normalized slashes.
export function localReturn(value?: string | null) {
  const path = value?.trim();
  if (!path || !/^\/(?!\/)/.test(path) || /[:\\\x00-\x1f\x7f]/.test(path)) return null;
  return path;
}

export function isMarketReturn(path?: string | null) {
  return !!path && /^\/market(?:[/?#]|$)/.test(path);
}

export function signupFor(destination?: string | null) {
  const path = localReturn(destination);
  if (!path) return '/signup';
  return (isMarketReturn(path) ? '/market-signup' : '/signup') + '?redirect=' + encodeURIComponent(path);
}

export function guestLinks(pathname: string, params: Pick<URLSearchParams, 'get'>) {
  if (['/market-signup', '/signup', '/login'].includes(pathname)) {
    const back = localReturn(params.get('redirect')) ?? (pathname === '/market-signup' ? '/market' : null);
    return { loginHref: back ? '/login?redirect=' + encodeURIComponent(back) : '/login', signupHref: signupFor(back) };
  }
  if (['/coaches', '/requirements', '/coach-agreement'].includes(pathname)) {
    return { loginHref: '/login', signupHref: '/signup/coach' };
  }
  const filters = new URLSearchParams();
  const keys = pathname === '/market'
    ? ['size', 'q', 'brand', 'type', 'condition', 'color', 'minPrice', 'maxPrice']
    : /^\/market\/listing\/[^/]+(?:\/(?:offer|checkout))?$/.test(pathname) ? ['size']
    : pathname === '/training' ? ['tab', 'type', 'coach', 'location', 'date', 'time'] : [];
  for (const key of keys) {
    const value = params.get(key);
    if (value) filters.set(key, value);
  }
  const returnHere = isMarketReturn(pathname) || pathname === '/training' || pathname.startsWith('/athlete/') || pathname.startsWith('/coach/');
  const destination = returnHere ? localReturn(pathname + (filters.size ? '?' + filters : '')) : null;
  return {
    loginHref: destination ? '/login?redirect=' + encodeURIComponent(destination) : '/login',
    signupHref: pathname === '/' ? '/market-signup' : signupFor(destination),
  };
}
