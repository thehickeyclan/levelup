begin;
create table public.market_storefront_handles (
  id uuid primary key default gen_random_uuid(),
  tenant_slug text not null,
  seller_id uuid references auth.users(id) on delete set null,
  handle text not null check (handle ~ '^[a-z][a-z0-9_]{2,18}[a-z0-9]$'
    and handle !~ '__' and length(regexp_replace(handle,'[^0-9]','','g')) <= 4),
  state text not null default 'pending'
    check (state in ('pending','active','retired','blocked','declined','cancelled')),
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
begin
  if tg_op='INSERT' then
    if new.state <> 'pending' or new.seller_id is null or new.reviewed_by is not null then
      raise exception 'Start with a pending request';
    end if;
    return new;
  end if;
  if new.handle <> old.handle or new.tenant_slug <> old.tenant_slug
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
commit;
