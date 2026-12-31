import { afterEach, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import React from 'react';
import { publicPair } from './search-pairs';
const f=vi.hoisted(()=>({summary:null as any}));
vi.mock('@/lib/market/public-catalog',()=>({listingSummary:async()=>f.summary}));
vi.mock('@/app/(market)/market/listing/[id]/listing-detail-client',()=>({default:({children}:any)=>children}));
import ListingPage,{generateMetadata} from '@/app/(market)/market/listing/[id]/page';
const params={params:Promise.resolve({id:'fixture'})};
afterEach(()=>vi.unstubAllGlobals());
it.each([0,1000,2350,null])('server HTML and social metadata never publish old listed postage %s',async shipping=>{
 f.summary={pair:publicPair({id:'fixture',brand:'ASICS',model:'Aggressor 4',listing_type:'sell',condition:'good',price_cents:11500,buy:true,swap:false,offers:true,sizes:[10]}),shipping,photo:'https://example.com/pair.jpg'};
 vi.stubGlobal('React',React);
 const m=await generateMetadata(params);
 const html=renderToStaticMarkup(React.createElement(React.Fragment,null,await ListingPage(params)));
 for(const text of [m.description,m.openGraph?.description,m.twitter?.description,html]){
   expect(text).toContain('$115');
   expect(text).toContain('Shipping is separate.');
   expect(text).not.toMatch(/\+ \$|Shipping included|free shipping/i);
 }
 expect(html).toContain('"price":"115.00"');
 expect(html).not.toContain('shippingDetails');
});
it('unknown/private listing does not acquire public metadata',async()=>{
 f.summary=null;
 const m=await generateMetadata(params);
 expect(m.robots).toEqual({index:false,follow:false});
 expect(m.description).toBeUndefined();
});
