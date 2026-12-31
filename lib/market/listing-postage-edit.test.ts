import { beforeEach, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from '@/app/api/market/listings/[id]/route';
const f=vi.hoisted(()=>({
  viewer:'seller', status:'active', locked:false, price:10000,postage:1000, patch:{} as Record<string, unknown>, writes:0
}));
vi.mock('@/lib/market/auth',()=>({requireMarketUser:async()=>({tenant:{slug:'guild'},user:{id:f.viewer},role:'parent',supabase:{from:()=>query()}})}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({}),createAdminClientIfAvailable:()=>null}));
vi.mock('@/lib/market/notify-seller-drop',()=>({notifySellerDropFollowers:vi.fn()}));
vi.mock('@/lib/market/notify-listing-followers',()=>({detectListingFollowEvents:()=>[],notifyListingFollowers:vi.fn()}));
vi.mock('@/lib/market/listing-mode-guards',async(importOriginal)=>({...await importOriginal<typeof import('@/lib/market/listing-mode-guards')>(),getListingModeConstraints:async()=>({can_change_mode:true})}));
vi.mock('@/lib/market/catalog-from-listing',()=>({feedListingToCatalog:vi.fn()}));
vi.mock('@/lib/activity-feed/market-listing-post',()=>({createMarketListingActivityPost:vi.fn()}));
function query(){
  let patch:Record<string,unknown>|undefined;
  const q={
    select:()=>q, eq:()=>q, is:()=>q,
    update:(value:Record<string,unknown>)=>{patch=value;return q;},
    async single(){
      const row={id:'pair',seller_id:'seller',status:f.status,listing_type:'sell',title:'Fixture',brand:'ASICS',model:'Fixture',price_cents:f.price,shipping_cents:f.postage,wear_state:'used',locked_buyer_id:f.locked?'buyer':null, accepts_offers:true};
      if(patch){f.patch=patch;f.writes++;return {data:{...row,...patch},error:null};}
      return {data:row,error:null};
    }
  }; return q;
}
const edit=(body:Record<string,unknown>)=>PATCH(new NextRequest('https://fixture.test',{method:'PATCH',body:JSON.stringify(body)}),{params:Promise.resolve({id:'pair'})});
beforeEach(()=>{f.viewer='seller';f.status='active';f.locked=false;f.postage=1000;f.price=10000;f.patch={};f.writes=0;});
it.each([0,1000,1850])('retains historical postage %s even with old client payload',async(postage)=>{
  f.postage=postage;const r=await edit({price_cents:12000,shipping_cents:999});expect(r.status).toBe(200);expect(f.patch).not.toHaveProperty('shipping_cents');expect((await r.json()).listing.shipping_cents).toBe(postage);expect(f.patch.price_cents).toBe(12000);
});
it('ignores old client postage when saving draft',async()=>{f.status='draft';expect((await edit({shipping_cents:850})).status).toBe(200);expect(f.patch).not.toHaveProperty('shipping_cents');});
it('rejects unauthorized and reserved edits without writing',async()=>{f.viewer='other';expect((await edit({shipping_cents:0})).status).toBe(403);f.viewer='seller';f.locked=true;expect((await edit({shipping_cents:0})).status).toBe(409);expect(f.writes).toBe(0);});

it('server rejects below-minimum new sale price and preserves unchanged existing low price',async()=>{
 expect((await edit({price_cents:2499})).status).toBe(400);expect(f.writes).toBe(0);
 f.price=1000;expect((await edit({price_cents:1000,description:'Same price'})).status).toBe(200);
 expect(f.patch.price_cents).toBe(1000);
 expect((await edit({price_cents:2500})).status).toBe(200);
});
