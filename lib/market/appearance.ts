// Browser-local preference only: no account, analytics, or server state.
export type MarketAppearance = 'light' | 'dark';
export const MARKET_APPEARANCE_KEY = 'guild-market-appearance';
export const MARKET_APPEARANCE_EVENT = 'guild-market-appearance-change';
export function marketAppearance(value: unknown): MarketAppearance {
  return value === 'dark' ? 'dark' : 'light';
}
export function marketAppearanceRoute(path: string, redirect?: string | null): boolean {
  return path === '/' || path === '/market' || path.startsWith('/market/') || path === '/market-signup' ||
    (path === '/login' && !!redirect && /^\/market(?:[/?#]|$)/.test(redirect) && !/[:\\\x00-\x1f\x7f]/.test(redirect));
}
// Fixed, non-user-controlled script, runs before paint. Failure leaves the light CSS default.
export const MARKET_APPEARANCE_BOOTSTRAP = "(function(){try{document.documentElement.dataset.guildAppearance=localStorage.getItem('guild-market-appearance')==='dark'?'dark':'light'}catch(e){document.documentElement.dataset.guildAppearance='light'}})();";
