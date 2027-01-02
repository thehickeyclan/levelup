import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { guildHubRoute, guildHubActive, guildCompactHeaderRoute } from '@/lib/guild-mobile-nav';
import { guestLinks } from '@/lib/auth/guest-navigation';
const src=(p:string)=>readFileSync(p,'utf8');
describe('Guild mobile app shell',()=>{
  it.each(['/','/market','/market/collect','/market/my-listings','/market/listing/pair-id','/training','/coaches'])('hub route %s has app navigation',p=>expect(guildHubRoute(p)).toBe(true));
  it.each(['/market/listing/new','/market/checkout','/market/listing/pair-id/checkout','/login','/admin','/market/giveaway'])('focused route %s keeps existing nav',p=>expect(guildHubRoute(p)).toBe(false));
  it('selects distinct Home, Market and Train',()=>{expect(guildHubActive('/')).toBe('home');expect(guildHubActive('/market/listing/pair-id')).toBe('market');expect(guildHubActive('/coaches')).toBe('train');});
  it('keeps the original Market query for signup and login',()=>{const params=new URLSearchParams('type=trade&brand=ASICS&size=10&q=exeo');const links=guestLinks('/market',params);expect(decodeURIComponent(links.loginHref)).toContain('/market?size=10&q=exeo&brand=ASICS&type=trade');expect(decodeURIComponent(links.signupHref)).toContain('/market?size=10&q=exeo&brand=ASICS&type=trade');});
  it('keeps one search, no mode rail, story discovery and private hub on browse',()=>{const s=src('app/(market)/market/market-browse-client.tsx');expect(s).toContain('<MarketSubNav browseOnly');expect(s).not.toContain('hidden md:block"><StoryRail');expect(s).toContain('stories={reels.length');expect(s).toContain('openPair');expect(s).toContain('rememberBrowse');expect(s).toContain('applyFilters={(values,saved)');const f=src('components/market/market-filters.tsx');expect(f).not.toContain('gm-mode-row');expect(f).toContain("key: 'type', label: 'Availability'");expect(f).toContain('DialogTrigger asChild');expect(f).toContain('Show results');});
  it('puts the four Home actions ahead of the photo rail in keyboard and mobile reading order',()=>{
    const web=src('components/home/guild-home-content.tsx');
    const rail = web.indexOf('{featured.map(');
    expect(rail).toBeGreaterThan(0);
    for (const action of ['/market','/market/listing/new','/market?type=trade','/market/my-listings']) {
      const at = web.indexOf('href="' + action + '"');
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(rail);
    }
    expect(rail).toBeLessThan(web.indexOf('{latest.map('));
    expect(web.indexOf('{latest.map(')).toBeLessThan(web.indexOf('<TrainingPreview'));
  });
  it('shares nav clearance with content and footer, including iOS insets and focused scrolling',()=>{
    const css=src('components/guild-mobile-shell.css');
    expect(css).toContain('--guild-nav-clearance: calc(57px + env(safe-area-inset-bottom, 0px))');
    expect(css).toContain('.guild-hub-content { padding-bottom: calc(var(--guild-nav-clearance) + 12px); }');
    expect(css).toContain('footer.guild-hub-footer { padding-bottom: calc(3rem + var(--guild-nav-clearance)); }');
    expect(css).toContain('scroll-padding-bottom: calc(var(--guild-nav-clearance) + 12px)');
    expect(css).toContain('(max-height: 700px)');
    expect(src('components/parent-bottom-nav-wrapper.tsx')).toContain('className="guild-hub-content"');
    expect(src('components/footer.tsx')).toContain('guild-hub-footer');
    expect(src('components/guild-mobile-nav.tsx')).toContain('guild-app-nav fixed');
  });
});

it.each(['/market/listing/abc/checkout','/market/listing/abc/offer','/market-signup','/login'])('focused route %s uses compact header but no bottom bar',p=>{expect(guildCompactHeaderRoute(p)).toBe(true);expect(guildHubRoute(p)).toBe(false)});
