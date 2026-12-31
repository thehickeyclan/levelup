// Shared high-level destinations; focused transaction/auth and staff workflows keep their own navigation.
export function guildHubRoute(path: string): boolean {
  return path === '/' || path === '/training' || path === '/coaches' || path === '/market' || (/^\/market\/listing\/[^/]+$/.test(path) && path !== '/market/listing/new') ||
    ['/market/collect', '/market/my-listings', '/market/offers', '/market/orders', '/market/seller'].some(p => path === p || path.startsWith(p + '/'));
}
export function guildHubActive(path: string) {
  if (path === '/') return 'home';
  if (path === '/market' || path.startsWith('/market/')) return 'market';
  if (path === '/training' || path === '/coaches') return 'train';
  return null;
}

// Focused Market/auth screens keep their existing return links and no bottom bar,
// but don't repeat the desktop section row on a phone.
export function guildCompactHeaderRoute(path: string): boolean {
  return guildHubRoute(path) || (path.startsWith('/market/') && path !== '/market/giveaway') ||
    path === '/login' || path === '/market-signup' || path === '/signup';
}
