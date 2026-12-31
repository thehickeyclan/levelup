import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { MarketFilters, filterSheetValues, TYPE_OPTIONS } from '@/components/market/market-filters';

it('renders only a single accessible filter trigger with no exposed chips for guests or signed-in',()=>{
  vi.stubGlobal('React',React);
  const props={type:'all' as const,brand:'all',color:'all',size:'',condition:'all' as const,minPrice:'',maxPrice:'',signedIn:false,savedOnly:false,onOpenBrands:()=>{},onHelp:()=>{},applyFilters:()=>{}};
  const render=(p:typeof props)=>renderToStaticMarkup(React.createElement(MarketFilters,p));
  let html=render(props);
  expect(html.match(/<button/g)).toHaveLength(1);
  expect(html).toContain('aria-label="Filters"');expect(html).not.toContain('Buy now');expect(html).not.toContain('Open to offers');expect(html).not.toContain('Saved pairs only');
  html=render({...props,signedIn:true,savedOnly:true});
  expect(html).toContain('aria-label="Filters, active"');expect(html.match(/<button/g)).toHaveLength(1);
  vi.unstubAllGlobals();
});
it('keeps all seven availability modes and uses clear non-negotiation filter language',()=>{
  expect(TYPE_OPTIONS.map(n=>n.id)).toEqual(['all','buy','trade','offer','rare','collection','collectors']);
  expect(TYPE_OPTIONS.find(n=>n.id==='offer')?.label).toBe('Open to offers');
});
it('applies all draft filters together, preserves custom ranges and removes them when not applicable',()=>{
  const matching={type:'offer',brand:'Asics',color:'blue',size:'10',condition:'good'};
  expect(filterSheetValues({...matching,price:'50-100'})).toEqual({...matching,minPrice:'50',maxPrice:'100'});
  expect(filterSheetValues({...matching,price:'custom'})).toEqual(matching);
  for(const type of ['collection','collectors'])expect(filterSheetValues({...matching,type,price:'custom'})).toEqual({...matching,type,minPrice:'',maxPrice:''});
  expect(filterSheetValues({type:'all',brand:'all',color:'all',size:'',condition:'all',price:'all'})).toEqual({type:'all',brand:'all',color:'all',size:'',condition:'all',minPrice:'',maxPrice:''});
});
