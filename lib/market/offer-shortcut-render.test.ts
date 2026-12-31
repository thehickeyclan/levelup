import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
const state=vi.hoisted(()=>({signedIn:true,offers:3 as number|null}));
vi.mock('next/navigation',()=>({usePathname:()=>'/market'}));
vi.mock('next/link',()=>({default:({href,children,...rest}:any)=>React.createElement('a',{href,...rest},children)}));
vi.mock('@/lib/hooks/use-market-nav-counts',()=>({useMarketNavCounts:()=>({signedIn:state.signedIn,counts:{offers:state.offers,saved:0,inbox:2,vault:1}})}));
vi.mock('@/components/market/market-stories',()=>({PostSheet:()=>null}));
vi.mock('@/components/market/market-stories.tsx',()=>({PostSheet:()=>null}));
import { MarketSubNav } from '@/components/market/market-sub-nav';
it('renders the actual compact nav with one prominent private Offers link, wrapping controls and clear aria status',()=>{
  vi.stubGlobal('React',React);
  const render=()=>renderToStaticMarkup(React.createElement(MarketSubNav,{compactOnMobile:true,pendingOffers:99}));
  state.signedIn=true;state.offers=3;
  let html=render();expect(html.match(/href="\/market\/offers"/g)).toHaveLength(1);expect(html).toContain('3 offers awaiting your response');expect(html).not.toContain('99');expect(html).toContain('grid-cols-4 md:grid-cols-6');expect(html).toContain('min-h-11 min-w-0 flex-wrap');
  state.offers=0;expect(render()).toContain('0 offers awaiting your response');
  state.offers=null;expect(render()).toContain('Offers, count unavailable');
  state.signedIn=false;html=render();expect(html).not.toContain('/market/offers');expect(html).not.toContain('awaiting your response');
  vi.unstubAllGlobals();
});

it('renders a single browse-only row, hides zero, keeps unknown distinct and never shows private counts for guests',()=>{
  vi.stubGlobal('React',React);
  const render=()=>renderToStaticMarkup(React.createElement(MarketSubNav,{browseOnly:true}));
  state.signedIn=true;state.offers=3;
  let html=render();
  for(const path of ['/market/offers','/messages?filter=market','/market/my-listings','/market/collect']) expect(html.split('href="'+path+'"')).toHaveLength(2);
  expect(html).toContain('3 offers awaiting your response');
  expect(html).toContain('Saved, 0 pairs');expect(html).not.toContain('>0</span>');
  expect(html).not.toContain('+ Add');expect(html).not.toContain('My training');expect(html).not.toContain('>Shop');
  state.offers=null;expect(render()).toContain('Offers, count unavailable');expect(render()).toContain('>—</span>');
  state.signedIn=false;html=render();expect(html).not.toContain('awaiting your response');expect(html).not.toContain('>—</span>');expect(html).not.toContain('>2</span>');
  vi.unstubAllGlobals();
});
