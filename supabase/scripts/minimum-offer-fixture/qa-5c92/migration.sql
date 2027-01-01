-- STAGED ONLY. No backfill. Apply only after approval and disposable role/concurrency tests.
create table public.guild_private_minimum_offers (
 tenant_slug text not null check (tenant_slug='guild'),
 listing_id uuid not null references public.market_listings(id) on delete cascade,
 seller_id uuid not null,
 minimum_cents integer not null check(minimum_cents>=2500),
 primary key(tenant_slug,listing_id)
);
alter table public.guild_private_minimum_offers enable row level security;
revoke all on public.guild_private_minimum_offers from public,anon,authenticated,service_role;

create function public.guild_minimum_offer_get(p_tenant text,p_listing uuid,p_actor uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare l public.market_listings%rowtype;
begin
 select * into l from public.market_listings where tenant_slug=p_tenant and id=p_listing;
 if p_tenant is distinct from 'guild' or not found or l.seller_id is distinct from p_actor then raise exception 'GUILD_MINIMUM_UNAVAILABLE'; end if;
 return (select minimum_cents from public.guild_private_minimum_offers where tenant_slug=p_tenant and listing_id=p_listing and seller_id=p_actor);
end $$;

create function public.guild_minimum_offer_set(p_tenant text,p_listing uuid,p_actor uuid,p_minimum integer,p_draft_only boolean default false)
returns integer language plpgsql security definer set search_path='' as $$
declare l public.market_listings%rowtype;
begin
 -- Common listing row lock serializes threshold changes, asking-price changes and cash offers.
 select * into l from public.market_listings where tenant_slug=p_tenant and id=p_listing for update;
 if p_tenant is distinct from 'guild' or not found or l.seller_id is distinct from p_actor or l.locked_buyer_id is not null or (p_draft_only and l.status<>'draft') or l.status not in ('draft','active','archived') then raise exception 'GUILD_MINIMUM_UNAVAILABLE'; end if;
 if p_minimum is null then
   delete from public.guild_private_minimum_offers where tenant_slug=p_tenant and listing_id=p_listing and seller_id=p_actor;
 elsif l.accepts_offers is not true or p_minimum<2500 or (l.price_cents is not null and p_minimum>l.price_cents) then
   raise exception 'GUILD_MINIMUM_INVALID';
 else
   insert into public.guild_private_minimum_offers values(p_tenant,p_listing,p_actor,p_minimum)
   on conflict(tenant_slug,listing_id) do update set minimum_cents=excluded.minimum_cents,seller_id=excluded.seller_id;
 end if;
 return p_minimum;
end $$;
revoke all on function public.guild_minimum_offer_get(text,uuid,uuid),public.guild_minimum_offer_set(text,uuid,uuid,integer,boolean) from public,anon,authenticated;
grant execute on function public.guild_minimum_offer_get(text,uuid,uuid),public.guild_minimum_offer_set(text,uuid,uuid,integer,boolean) to service_role;

create function public.guild_guard_new_cash_minimum()
returns trigger language plpgsql security definer set search_path='' as $$
declare l public.market_listings%rowtype; floor_cents integer;
begin
 if new.tenant_slug is distinct from 'guild' or new.offer_type is distinct from 'cash' then return new; end if;
 select * into l from public.market_listings where tenant_slug=new.tenant_slug and id=new.listing_id for update;
 -- Recheck after acquiring the same lock used by reservation, listing edits, and minimum writes.
 if not found or l.status is distinct from 'active' or l.locked_buyer_id is not null
    or l.seller_id is null or l.seller_id is not distinct from new.buyer_id
    or l.listing_type is null or l.listing_type not in ('sell','collection','vault')
    or (l.listing_type = 'collection' and l.accepts_offers is false)
    or (l.listing_type = 'sell' and l.price_cents is not null and (l.price_cents <= 0 or l.accepts_offers is false))
 then raise exception 'GUILD_CASH_OFFER_UNAVAILABLE'; end if;
 select minimum_cents into floor_cents from public.guild_private_minimum_offers where tenant_slug=new.tenant_slug and listing_id=new.listing_id and seller_id=l.seller_id;
 if floor_cents is not null and (new.amount_cents is null or new.amount_cents<floor_cents) then raise exception 'GUILD_CASH_OFFER_UNAVAILABLE'; end if;
 -- Match existing lazy expiry only after eligibility, in the same transaction.
 update public.market_offers set status='expired'
 where tenant_slug=new.tenant_slug and listing_id=new.listing_id and buyer_id=new.buyer_id
 and expires_at<=statement_timestamp()
 and (status='pending' or (status='countered' and (message='GUILD_QUOTE_REQUIRED_V1' or right(message,length(E'\nGUILD_QUOTE_REQUIRED_V1'))=E'\nGUILD_QUOTE_REQUIRED_V1' or message='GUILD_QUOTE_REQUIRED_V2_FLAT7_20261231' or right(message,length(E'\nGUILD_QUOTE_REQUIRED_V2_FLAT7_20261231'))=E'\nGUILD_QUOTE_REQUIRED_V2_FLAT7_20261231')));
 return new;
end $$;
create trigger guild_guard_new_cash_minimum before insert on public.market_offers for each row execute function public.guild_guard_new_cash_minimum();

create function public.guild_guard_asking_price_minimum()
returns trigger language plpgsql security definer set search_path='' as $$
declare floor_cents integer;
begin
 if old.tenant_slug is distinct from 'guild' then return new; end if;
 select minimum_cents into floor_cents from public.guild_private_minimum_offers where tenant_slug=old.tenant_slug and listing_id=old.id and seller_id=old.seller_id;
 if floor_cents is not null and (new.seller_id is distinct from old.seller_id or new.tenant_slug is distinct from old.tenant_slug or (new.price_cents is not null and new.price_cents<floor_cents)) then raise exception 'GUILD_MINIMUM_INVALID'; end if;
 return new;
end $$;
create trigger guild_guard_asking_price_minimum before update of price_cents,seller_id,tenant_slug on public.market_listings for each row execute function public.guild_guard_asking_price_minimum();
revoke all on function public.guild_guard_new_cash_minimum(),public.guild_guard_asking_price_minimum() from public,anon,authenticated,service_role;
