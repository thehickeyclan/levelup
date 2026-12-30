import React from 'react';
import {headers} from 'next/headers';
import {redirect,notFound} from 'next/navigation';
import {getTenantFromRequestHeaders} from '@/config/tenants';
import {createClient} from '@/lib/supabase/server';
import {ownerAllowed,periodOf,windows} from '@/lib/market/owner-dashboard';
import {OwnerDashboard} from './dashboard';
import './dashboard.css';
export const dynamic='force-dynamic';
export const revalidate=0;
/** Private draft only. No production RPC, permission, or feature setting added. */
export default async function Page({searchParams}:{searchParams:Promise<{period?:string}>}) {
  const tenant=getTenantFromRequestHeaders(await headers()); if(tenant?.slug!=='guild') notFound();
  const db=await createClient(tenant.slug);
  const {data:{user},error}=await db.auth.getUser(); if(error||!user) redirect('/login');
  const role=await db.from('users').select('role').eq('id',user.id).single();
  if(role.error||!ownerAllowed(tenant.slug,user.id,role.data?.role,process.env.GUILD_MARKET_OWNER_ID)) notFound();
  const period=periodOf((await searchParams).period);
  redirect('/admin/market?view=overview&period='+period);
}
