import {notFound,redirect} from 'next/navigation';
import {manualPostageEnabled} from '@/lib/market/manual-postage-enabled';
import {requireMarketUser} from '@/lib/market/auth';
import {ManualDeal} from './manual-deal';
export default async function Page({params}:{params:Promise<{id:string}>}){
  const {id}=await params;
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))notFound();
  const auth=await requireMarketUser();
  if(auth.error){if(auth.error.status===401)redirect('/login?redirect='+encodeURIComponent('/market/manual-postage/'+id));notFound();}
  if(!manualPostageEnabled(auth.tenant.slug))notFound();
  return <ManualDeal id={id}/>;
}
