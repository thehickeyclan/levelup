import Stripe from 'stripe';
import {getTenantConfig} from '@/config/tenants';
import {createAdminClient} from '@/lib/supabase/admin';
import {check} from './adapter';

export function runtime(){
  const e=process.env;
  check(e.GUILD_MANUAL_LIVE_ACCOUNT?.match(/^acct_[A-Za-z0-9]+$/)&&e.GUILD_MANUAL_LIVE_KEY?.startsWith('sk_live_')&&
    e.GUILD_MANUAL_LIVE_WEBHOOK?.startsWith('whsec_')&&e.VERCEL_ENV==='production'&&
    getTenantConfig('guild').supabaseUrl==='https://zbpjayhcnnasfddasnpi.supabase.co');
  return {stripe:new Stripe(e.GUILD_MANUAL_LIVE_KEY!),account:e.GUILD_MANUAL_LIVE_ACCOUNT!,secret:e.GUILD_MANUAL_LIVE_WEBHOOK!};
}
export async function bind(stripe:Stripe,account:string,reconcile=false){
  const db=createAdminClient('guild');
  const contract=await db.rpc('guild_live_contract');
  check(!contract.error&&contract.data==='market-live-v1');
  const [a,b]=await Promise.all([stripe.accounts.retrieve(),stripe.balance.retrieve()]);
  check(a.id===account&&(reconcile||(a.charges_enabled&&a.payouts_enabled))&&b.livemode===true);
  return db;
}
