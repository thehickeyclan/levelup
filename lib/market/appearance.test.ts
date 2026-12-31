import {describe,it,expect} from 'vitest';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {marketAppearance,marketAppearanceRoute,MARKET_APPEARANCE_BOOTSTRAP,MARKET_APPEARANCE_KEY} from './appearance';
describe('Guild market appearance',()=>{
 it('defaults to warm light; only a valid explicit dark choice changes it',()=>{
  for(const input of [null,undefined,'','light','invalid',1]) expect(marketAppearance(input)).toBe('light');
  expect(marketAppearance('dark')).toBe('dark');
 });
 it('applies before paint and handles denied storage',()=>{
  for(const value of ['dark','light',null,'invalid']){
   const document={documentElement:{dataset:{guildAppearance:''}}};
   runInNewContext(MARKET_APPEARANCE_BOOTSTRAP,{document,localStorage:{getItem:(key:string)=>{expect(key).toBe(MARKET_APPEARANCE_KEY);return value;}}});
   expect(document.documentElement.dataset.guildAppearance).toBe(marketAppearance(value));
  }
  const document={documentElement:{dataset:{guildAppearance:''}}};
  runInNewContext(MARKET_APPEARANCE_BOOTSTRAP,{document,localStorage:{getItem:()=>{throw Error('blocked');}}});
  expect(document.documentElement.dataset.guildAppearance).toBe('light');
 });
 it('scopes Home and Market, does not restyle training or admin',()=>{
  for(const p of ['/','/market','/market/listing/abc/checkout','/market/orders','/market-signup'])expect(marketAppearanceRoute(p)).toBe(true);
  for(const p of ['/training','/coaches','/account','/admin/market','/login'])expect(marketAppearanceRoute(p)).toBe(false);
 });
 it('uses actual reflow instead of cropping overflowing controls',()=>{
  const css=readFileSync('app/market-appearance.css','utf8');
  expect(css).toContain('grid-template-columns:minmax(36px,1fr) auto auto');
  expect(css).toContain('word-break:normal');
  expect(css).toContain('.theme-market .gv-strip {flex-wrap:wrap');
  const login=readFileSync('app/(auth)/login/page.tsx','utf8');
  expect(login).toContain('flex flex-wrap items-center justify-between gap-2');
  expect(marketAppearanceRoute('/login','/market/listing/abc?size=10')).toBe(true);
  expect(marketAppearanceRoute('/login','/training')).toBe(false);
  expect(css).toContain('.guild-featured-heading { flex-wrap:wrap');
  expect(css).toContain('.guild-featured-arrows button { width:44px; height:44px');
  expect(css).not.toMatch(/(?:html|body)\s*\{[^}]*overflow-x:\s*hidden/);
 });
 it('uses text colors with WCAG AA contrast against warm paper and gold actions',()=>{
  function luminance(hex:string){const v=hex.match(/../g)!.map(c=>parseInt(c,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4);return .2126*v[0]+.7152*v[1]+.0722*v[2];}
  for(const [fg,bg] of [['191714','faf8f4'],['5e5951','faf8f4'],['76521d','faf8f4'],['17140f','dbb570']]){
   const a=luminance(fg),b=luminance(bg);expect((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toBeGreaterThanOrEqual(4.5);
  }
 });
});
