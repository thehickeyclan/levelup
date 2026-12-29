import 'server-only';
import { NextResponse } from 'next/server';
import { marketServer } from './auth';
import { sellerFallbackDisplayName } from './seller';
import { checkHandle, type HandleEditorState } from '@/apps/mobile/lib/storefront-handle';
import type { SupabaseClient } from '@supabase/supabase-js';

export const handlesEnabled = () => process.env.GUILD_MARKET_HANDLES === '1';
// During rollback, freeze requests and reviews but keep approved names and links working.
export const handlesReadable = () => handlesEnabled() || process.env.GUILD_MARKET_HANDLES === 'readonly';
export function handleDb(tenant: string) {
  if (tenant !== 'guild' || !handlesReadable()) return;
  try {
    return marketServer(tenant);
  } catch {
    return undefined;
  }
}
// This list can only narrow the existing admin gate. Never authorize via email or editable profile data.
export const handleReviewer = (tenant: string, id: string) =>
  tenant === 'guild' &&
  validId(id) &&
  (process.env.GUILD_MARKET_HANDLE_REVIEWERS ?? '').split(',').some((value) => value.trim() === id);
export const handleTable = 'market_storefront_handles';
export const validId = (id: unknown): id is string =>
  typeof id === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id);
export const reply = (body: object, status = 200) =>
  NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  });
const busy = (code?: string) => code === '55P03' || code === '40P01' || code === '40001';
const retry = () => failure('The account or listing is changing. Refresh and try again.', 409);
export const failure = (error = 'Could not update the handle. Try again.', status = 503) =>
  reply({ error }, status);

// Only a seller with a public pair can request a name. A private Vault entry is never evidence.
export async function publicSeller(db: SupabaseClient, tenant: string, owner: string) {
  const { data, error } = await db
    .from('market_listings')
    .select('id,market_listing_sizes(quantity)')
    .eq('tenant_slug', tenant)
    .eq('seller_id', owner)
    .is('locked_buyer_id', null)
    .eq('status', 'active')
    .in('listing_type', ['sell', 'trade', 'collection', 'vault'])
    .order('created_at', { ascending: false })
    .order('id')
    .limit(250);
  return (
    !error &&
    !!data?.some(
      (row) =>
        !row.market_listing_sizes?.length ||
        row.market_listing_sizes.some((size: { quantity: number }) => size.quantity > 0),
    )
  );
}

export async function editorState(
  db: SupabaseClient,
  tenant: string,
  owner: string,
  canRequest: boolean,
): Promise<HandleEditorState | undefined> {
  const { data, error } = await db
    .from(handleTable)
    .select('id,handle,state,owner:users!inner(id)')
    .is('owner.archived_at', null)
    .eq('tenant_slug', tenant)
    .eq('seller_id', owner)
    .in('state', ['active', 'pending'])
    .limit(2);
  if (error || !data || (!canRequest && !data.length)) return;
  const current = (state: string) => {
    const row = data.find((r) => r.state === state);
    return row && { id: row.id, handle: row.handle };
  };
  const { data: last } = await db
    .from(handleTable)
    .select('state,owner:users!inner(id)')
    .is('owner.archived_at', null)
    .neq('state', 'conflict')
    .eq('tenant_slug', tenant)
    .eq('seller_id', owner)
    .order('created_at', { ascending: false })
    .order('id')
    .limit(1);
  return {
    active: current('active'),
    pending: current('pending'),
    fallback: sellerFallbackDisplayName(owner),
    declined: last?.[0]?.state === 'declined' || last?.[0]?.state === 'blocked',
    canRequest,
  };
}

export async function changeHandle(
  db: SupabaseClient,
  tenant: string,
  owner: string,
  body: { action?: unknown; handle?: unknown; id?: unknown },
) {
  if (body.action === 'request') {
    const { handle, error } = checkHandle(body.handle);
    if (error) return failure(error, 400);
    if (!(await publicSeller(db, tenant, owner)))
      return failure('List a public pair before requesting a handle.', 403);
    // Quota, collision accounting and public eligibility are enforced in the insert transaction.
    const result = await db
      .from(handleTable)
      .insert({ tenant_slug: tenant, seller_id: owner, handle })
      .select('state')
      .single();
    if (busy(result.error?.code)) return retry();
    if (result.error?.code === 'GM429')
      return failure('Request limit reached. Try again in 24 hours.', 429);
    if (result.error?.code === 'GM403')
      return failure('A public pair and active account are required.', 403);
    if (result.error?.code === '23505' || result.data?.state === 'conflict')
      return failure(
        'That name or a similar one is unavailable, or you already have a request pending.',
        409,
      );
    return result.error || result.data?.state !== 'pending' ? failure() : reply({ ok: true }, 201);
  }
  if ((body.action !== 'cancel' && body.action !== 'reset') || !validId(body.id))
    return failure('Invalid request.', 400);
  const cancel = body.action === 'cancel';
  const result = await db
    .from(handleTable)
    .update({ state: cancel ? 'cancelled' : 'retired' })
    .eq('tenant_slug', tenant)
    .eq('seller_id', owner)
    .eq('id', body.id)
    .eq('state', cancel ? 'pending' : 'active')
    .select('id')
    .maybeSingle();
  if (busy(result.error?.code)) return retry();
  if (result.error) return failure();
  return result.data
    ? reply({ ok: true })
    : failure('Request already changed. Refresh your storefront.', 409);
}

export async function reviewHandle(
  db: SupabaseClient,
  tenant: string,
  reviewer: string,
  body: { id?: unknown; action?: unknown },
) {
  if (
    !validId(body.id) ||
    typeof body.action !== 'string' ||
    !['approve', 'decline', 'block'].includes(body.action)
  )
    return failure('Invalid review.', 400);
  const { data: row, error } = await db
    .from(handleTable)
    .select('seller_id,handle,state,owner:users!inner(id)')
    .is('owner.archived_at', null)
    .eq('tenant_slug', tenant)
    .eq('id', body.id)
    .maybeSingle();
  if (error) return failure();
  const block = body.action === 'block',
    approve = body.action === 'approve';
  if (!row || !(block ? ['active', 'retired'].includes(row.state) : row.state === 'pending'))
    return failure('Request already changed.', 409);
  if (row.seller_id === reviewer) return failure('Another admin must review your handle.', 403);
  if (
    approve &&
    (!row.seller_id || checkHandle(row.handle).error || !(await publicSeller(db, tenant, row.seller_id)))
  )
    return failure('Handle or storefront is no longer eligible.', 409);
  const result = await db
    .from(handleTable)
    .update({ state: block ? 'blocked' : approve ? 'active' : 'declined', reviewed_by: reviewer })
    .eq('tenant_slug', tenant)
    .eq('id', body.id)
    .eq('seller_id', row.seller_id)
    .in('state', block ? ['active', 'retired'] : ['pending'])
    .select('id')
    .maybeSingle();
  if (result.error?.code === 'GM403')
    return failure('Review eligibility changed. Refresh and retry.', 409);
  if (busy(result.error?.code)) return retry();
  if (result.error) return failure();
  return result.data ? reply({ ok: true }) : failure('Request already changed.', 409);
}
