-- Review only. Apply atomically before application rollout. No UPDATE/backfill.
set local lock_timeout='2s';
alter table public.market_listings add column last_published_at timestamptz;
create function public.guild_market_publication_time() returns trigger
language plpgsql set search_path='' as $$
begin
  if TG_OP='INSERT' then
    new.last_published_at := case when new.tenant_slug='guild' and new.status='active' then clock_timestamp() end;
  else
    new.last_published_at := old.last_published_at;
    if old.tenant_slug='guild' then
      new.created_at := old.created_at;
      if new.tenant_slug='guild' and old.status in ('draft','archived') and new.status='active' then
        new.last_published_at := clock_timestamp();
      end if;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guild_market_publication_time() from public, anon, authenticated;
create trigger guild_market_publication_time before insert or update on public.market_listings
for each row execute function public.guild_market_publication_time();
create view public.guild_market_stock with (security_invoker=true) as
 select s.*, l.last_published_at
 from public.market_stock s join public.market_listings l on s.id=l.id and s.tenant_slug=l.tenant_slug
 where s.tenant_slug='guild';
revoke all on public.guild_market_stock from public,anon,authenticated,service_role;
grant select on public.guild_market_stock to service_role;
notify pgrst, 'reload schema';
