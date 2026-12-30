begin;
create table public.market_storefront_handles (
  id uuid primary key default gen_random_uuid(),
  tenant_slug text not null,
  seller_id uuid references public.users(id) on delete set null,
  handle text check (handle ~ '^[a-z][a-z0-9_]{2,18}[a-z0-9]$'
    and handle !~ '__' and length(regexp_replace(handle,'[^0-9]','','g')) <= 4),
  state text not null default 'pending'
    check (state in ('pending','active','retired','blocked','declined','cancelled','conflict')),
  check ((handle is null) = (state='conflict')),
  created_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id) on delete set null,
  check (reviewed_by is distinct from seller_id or seller_id is null)
);
alter table public.market_storefront_handles enable row level security;
revoke all on public.market_storefront_handles from public, anon, authenticated;
create unique index market_handle_claim on public.market_storefront_handles
  (tenant_slug, translate(handle,'0134578l_','oieastbi'))
  where state in ('pending','active','retired','blocked');
create unique index market_handle_slot on public.market_storefront_handles
  (tenant_slug,seller_id,state) where state in ('pending','active');
create index market_handle_recent on public.market_storefront_handles(tenant_slug,seller_id,created_at desc);
create index market_handle_queue on public.market_storefront_handles(tenant_slug,state,created_at,id);
create index market_handle_redirect on public.market_storefront_handles(tenant_slug,handle);
create function public.market_handle_replace() returns trigger language plpgsql
set search_path = pg_catalog as $$
declare
  name_key text;
  pair uuid;
  admitted integer;
  attempts integer;
begin
  if tg_op='INSERT' or (new.state='active' and old.state='pending') then
    -- Anonymization takes the user lock before the handle lock. A review already
    -- holds the handle, so never wait here and risk aborting the deletion.
    -- Lock the parent FOR UPDATE to serialize even the first referencing size insert.
    perform 1 from public.users where id=new.seller_id and archived_at is null for share nowait;
    if not found then raise exception 'Inactive account' using errcode='GM403'; end if;
    select l.id into pair from public.market_listings l
      where l.tenant_slug=new.tenant_slug and l.seller_id=new.seller_id
        and l.status='active' and l.locked_buyer_id is null
        and l.listing_type in ('sell','trade','collection','vault')
        and (not exists (select 1 from public.market_listing_sizes where listing_id=l.id)
          or exists (select 1 from public.market_listing_sizes where listing_id=l.id and quantity>0))
      order by l.id limit 1 for update of l nowait;
    if pair is null then raise exception 'No public pair' using errcode='GM403'; end if;
    perform 1 from public.market_listing_sizes where listing_id=pair for share nowait;
    if found and not exists (select 1 from public.market_listing_sizes where listing_id=pair and quantity>0)
      then raise exception 'No public stock' using errcode='GM403'; end if;
  end if;
  if tg_op='INSERT' then
    if new.state <> 'pending' or new.seller_id is null or new.reviewed_by is not null then
      raise exception 'Start with a pending request';
    end if;
    -- Serialize by owner, then by canonical name. Unique indexes are the final backstop.
    perform pg_advisory_xact_lock(5101,hashtext(new.tenant_slug || ':' || new.seller_id::text));
    new.created_at := clock_timestamp();
    select count(*) filter (where state <> 'conflict'), count(*) into admitted, attempts
      from public.market_storefront_handles
      where tenant_slug=new.tenant_slug and seller_id=new.seller_id
        and created_at >= new.created_at - interval '24 hours';
    if admitted >= 3 or attempts >= 10 then
      raise exception 'Too many requests' using errcode='GM429';
    end if;
    name_key := translate(new.handle,'0134578l_','oieastbi');
    perform pg_advisory_xact_lock(5102,hashtext(new.tenant_slug || ':' || name_key));
    if exists (select 1 from public.market_storefront_handles where tenant_slug=new.tenant_slug
        and seller_id=new.seller_id and state='pending')
      or exists (select 1 from public.market_storefront_handles where tenant_slug=new.tenant_slug
        and state in ('pending','active','retired','blocked')
        and translate(handle,'0134578l_','oieastbi')=name_key) then
      -- Count conflicts without saving another seller's requested name.
      new.state := 'conflict';
      new.handle := null;
    end if;
    return new;
  end if;
  if new.handle is distinct from old.handle or new.tenant_slug <> old.tenant_slug
    or new.id <> old.id or new.created_at <> old.created_at
    or (new.seller_id is not null and new.seller_id is distinct from old.seller_id) then
    raise exception 'Do not reassign a handle';
  end if;
  if new.seller_id is null and old.state='pending' then
    new.state := 'cancelled';
  end if;
  if new.state=old.state then return new; end if;
  if not ((old.state='pending' and new.state in ('active','declined','cancelled'))
    or (old.state='active' and new.state in ('retired','blocked'))
    or (old.state='retired' and new.state='blocked')) then
    raise exception 'Invalid handle transition';
  end if;
  if new.state in ('active','declined','blocked') then
    perform 1 from public.users where id=new.reviewed_by and role='admin' and archived_at is null for share nowait;
    if not found then raise exception 'Reviewer unavailable' using errcode='GM403'; end if;
  end if;
  if new.state='active' then
    if old.state <> 'pending' or new.reviewed_by is null or new.seller_id is null then
      raise exception 'Review required';
    end if;
    update public.market_storefront_handles set state='retired'
      where tenant_slug=new.tenant_slug and seller_id=new.seller_id and state='active';
  end if;
  return new;
end $$;
revoke all on function public.market_handle_replace() from public, anon, authenticated;
create trigger market_handle_replace before insert or update on public.market_storefront_handles
  for each row execute function public.market_handle_replace();
-- Ordinary archival only hides names. The existing anonymization flow also scrubs
-- the email and soft-deletes auth, so detach its history in the same transaction.
create function public.market_handle_anonymize() returns trigger language plpgsql
set search_path = pg_catalog as $$
begin
  update public.market_storefront_handles set seller_id=null where seller_id=new.id;
  return new;
end $$;
revoke all on function public.market_handle_anonymize() from public, anon, authenticated;
create trigger market_handle_anonymize after update of archived_at, email on public.users
  for each row when (new.archived_at is not null and new.email='deleted-' || new.id::text || '@anonymized.invalid')
  execute function public.market_handle_anonymize();
commit;
