// Map shared storefront URLs to the existing iPhone screen. Only the server
// knows which names are public, retired or disabled. Never cache that mapping.
const origin = 'https://www.wrestlingguild.com';
const sellerPath = /^\/market\/seller\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\/?$/i;
const shortPath = /^\/market\/s\/([a-z][a-z0-9_]{3,19})\/?$/i;

export async function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  if (typeof path !== 'string') return '/market';
  const match =
    /^(?:https:\/\/(?:www\.)?wrestlingguild\.com|guild:\/\/|guild:\/)?(\/market\/(?:seller|s)\/[^?#]*)(?:[?#].*)?$/i.exec(
      path,
    );
  if (!match) return path;
  const id = sellerPath.exec(match[1])?.[1];
  if (id) return '/seller/' + id;
  const handle = shortPath.exec(match[1])?.[1];
  if (!handle) return '/market';

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(origin + '/market/s/' + handle.toLowerCase(), {
      method: 'HEAD',
      credentials: 'omit',
      signal: controller.signal,
    });
    if (!response.ok) return '/market';
    const target = new URL(response.url);
    const seller = sellerPath.exec(target.pathname)?.[1];
    if (target.origin === origin && !target.username && !target.password && seller)
      return '/seller/' + seller;
  } catch {
    // Invalid, offline and unavailable storefronts must never break launch.
  } finally {
    clearTimeout(timeout);
  }
  return '/market';
}
