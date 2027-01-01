-- STAGED ONLY. Do not apply to production or activate until reviewed and isolated E2E passes.
-- Terms marker is immutable; pre-existing offers retain NULL. Service role only.
alter table public.market_offers add column if not exists postage_policy text check (postage_policy is null or (postage_policy='manual-v1' and offer_type='cash'));
alter table public.market_offers add column manual_buy_now boolean not null default false check (not manual_buy_now or postage_policy is not distinct from 'manual-v1');
create table public.market_manual_postage_deals (
  offer_id uuid primary key references public.market_offers(id) on delete restrict,
  tenant_slug text not null, listing_id uuid not null references public.market_listings(id),
  buyer_id uuid not null, seller_id uuid not null,
  locked_at timestamptz not null,
  state jsonb not null,
  address_ciphertext text,
  check (buyer_id<>seller_id),
  check (state->>'policy'='manual-postage-v1'),
  check (state->>'offerId'=offer_id::text and state->>'tenant'=tenant_slug and state->>'listingId'=listing_id::text and state->>'buyerId'=buyer_id::text and state->>'sellerId'=seller_id::text)
);
-- Only active reservation can lock a listing; old history is retained.
create unique index market_manual_one_active on public.market_manual_postage_deals(tenant_slug,listing_id)
where state->>'stage' not in ('expired','completed','payout_recorded','refunded','disputed');
alter table public.market_manual_postage_deals enable row level security;
revoke all on public.market_manual_postage_deals from public,anon,authenticated,service_role;
grant select,insert,update on public.market_manual_postage_deals to service_role;

-- Prevent bypass through a legacy accept or direct client update. Neither old terms nor new terms can be rewritten.
create function public.market_manual_offer_guard() returns trigger language plpgsql set search_path='' as $$
begin
  if tg_op='INSERT' then
    if new.postage_policy is not null and current_user not in ('service_role','postgres') then raise exception 'manual offer server only'; end if;
  elsif new.postage_policy is distinct from old.postage_policy or new.manual_buy_now is distinct from old.manual_buy_now then raise exception 'immutable offer postage terms';
  elsif old.postage_policy='manual-v1' and (
    new.amount_cents is distinct from old.amount_cents or new.buyer_id is distinct from old.buyer_id
    or new.listing_id is distinct from old.listing_id or new.tenant_slug is distinct from old.tenant_slug
    or new.offer_type is distinct from old.offer_type or new.message is distinct from old.message
    or new.expires_at is distinct from old.expires_at
    or new.accepted_order_id is distinct from old.accepted_order_id or new.accepted_trade_id is distinct from old.accepted_trade_id
    or (new.status='accepted' and not exists(select 1 from public.market_manual_postage_deals d where d.offer_id=old.id and d.tenant_slug=old.tenant_slug and d.buyer_id=old.buyer_id))
  ) then raise exception 'manual offer requires manual reservation';
  end if; return new;
end $$;
create trigger market_manual_offer_guard before insert or update on public.market_offers for each row execute function public.market_manual_offer_guard();

-- Fence the listing against legacy release/edit while a manual reservation exists.
create function public.market_manual_lock_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
  if exists(select 1 from public.market_manual_postage_deals d where d.tenant_slug=old.tenant_slug and d.listing_id=old.id
    and d.state->>'stage' not in ('expired','completed','payout_recorded','refunded','disputed'))
    and (new.locked_buyer_id is distinct from old.locked_buyer_id or new.locked_at is distinct from old.locked_at
    or new.status is distinct from old.status or new.seller_id is distinct from old.seller_id
    or new.tenant_slug is distinct from old.tenant_slug) then raise exception 'manual reservation active';
  end if; return new;
end $$;
create trigger market_manual_lock_guard before update on public.market_listings for each row execute function public.market_manual_lock_guard();

-- Lock the actual parent listing row (same row updated by Buy Now) and specific offer, never create payable order.
-- First release deliberately supports individual pairs only; sized inventory runs must continue existing flow.
create function public.market_manual_reserve(p_tenant text,p_offer uuid,p_actor uuid,p_fee integer)
returns jsonb language plpgsql set search_path='' as $$
declare o public.market_offers%rowtype; l public.market_listings%rowtype; d public.market_manual_postage_deals%rowtype; stamp timestamptz; state jsonb;
begin
  select * into o from public.market_offers where id=p_offer and tenant_slug=p_tenant;
  if not found or o.postage_policy is distinct from 'manual-v1' then raise exception 'unavailable'; end if;
  select * into l from public.market_listings where id=o.listing_id and tenant_slug=p_tenant for update;
  if not found or p_actor is null or l.seller_id<>p_actor then raise exception 'unavailable'; end if;
  select * into o from public.market_offers where id=p_offer and tenant_slug=p_tenant for update;
  select * into d from public.market_manual_postage_deals where offer_id=p_offer and tenant_slug=p_tenant;
  if found then return d.state; end if;
  stamp:=clock_timestamp();
  if o.id is null or o.amount_cents is null then raise exception 'missing offer'; end if;
  if o.status<>'pending' or o.expires_at<=stamp or o.buyer_id=l.seller_id or o.offer_type<>'cash' or o.amount_cents<2500
    or l.status<>'active' or l.locked_buyer_id is not null or l.listing_type not in ('sell','collection','vault') or (not o.manual_buy_now and l.accepts_offers is not true)
    or (o.manual_buy_now and (l.listing_type<>'sell' or o.amount_cents is distinct from l.price_cents))
    or exists(select 1 from public.market_listing_sizes s where s.listing_id=l.id)
    or p_fee is distinct from round(o.amount_cents::numeric * .07)::integer
  then raise exception 'unavailable'; end if;
  state:=jsonb_build_object('policy','manual-postage-v1','tenant',p_tenant,'id',p_offer,'offerId',p_offer,'listingId',l.id,'buyerId',o.buyer_id,'sellerId',l.seller_id,'itemCents',o.amount_cents,'platformFeeCents',p_fee,'feePolicy','guild-sale-flat7-v1','revision',1,'stage','destination','deadline',floor(extract(epoch from stamp+interval '24 hours')*1000)::bigint,'reservationExpiresAt',floor(extract(epoch from stamp+interval '72 hours')*1000)::bigint);
  update public.market_listings set locked_buyer_id=o.buyer_id,locked_at=stamp where id=l.id and tenant_slug=p_tenant;
  insert into public.market_manual_postage_deals(offer_id,tenant_slug,listing_id,buyer_id,seller_id,locked_at,state)
    values(p_offer,p_tenant,l.id,o.buyer_id,l.seller_id,stamp,state);
  update public.market_offers set status='accepted' where id=o.id and tenant_slug=p_tenant;
  return state;
end $$;

-- Service-only CAS of a server-computed next state, with immutable quote origin and exact lock.
-- No direct client access. Payment/fulfillment stages require trusted provider adapter, NOT client data.
create function public.market_manual_advance(p_tenant text,p_offer uuid,p_actor uuid,p_expected integer,p_next jsonb,p_address text default null)
returns jsonb language plpgsql set search_path='' as $$
declare d public.market_manual_postage_deals%rowtype; l public.market_listings%rowtype; k text; old_stage text; next_stage text; now_ms bigint;
begin
  select * into d from public.market_manual_postage_deals where offer_id=p_offer and tenant_slug=p_tenant;
  if not found or p_actor is null or p_actor not in (d.buyer_id,d.seller_id) then raise exception 'unavailable'; end if;
  select * into l from public.market_listings where id=d.listing_id and tenant_slug=p_tenant for update;
  select * into d from public.market_manual_postage_deals where offer_id=p_offer and tenant_slug=p_tenant for update;
  now_ms:=floor(extract(epoch from clock_timestamp())*1000);
  if l.locked_buyer_id is distinct from d.buyer_id or l.locked_at is distinct from d.locked_at then raise exception 'reservation unavailable'; end if;
  if p_expected is null or (d.state->>'revision')::integer is distinct from p_expected or (p_next->>'revision')::integer is distinct from p_expected+1 then raise exception 'stale revision'; end if;
  foreach k in array array['policy','tenant','id','offerId','listingId','buyerId','sellerId','itemCents','platformFeeCents','feePolicy','reservationExpiresAt'] loop
    if p_next->k is distinct from d.state->k then raise exception 'immutable terms'; end if;
  end loop;
  old_stage:=d.state->>'stage'; next_stage:=p_next->>'stage';
  if next_stage is null or old_stage is null or d.state->>'deadline' is null or
      (next_stage<>'expired' and p_next->>'deadline' is null) then raise exception 'incomplete transition'; end if;
  if next_stage='expired' and old_stage in ('destination','quote','tax','payment') and (d.state->>'deadline')::bigint<=now_ms then
    update public.market_manual_postage_deals set state=p_next,address_ciphertext=null where offer_id=p_offer;
    update public.market_listings set locked_buyer_id=null,locked_at=null where id=d.listing_id and tenant_slug=p_tenant;
    return p_next;
  end if;
  if (d.state->>'deadline')::bigint<=now_ms or (p_next->>'deadline')::bigint>(d.state->>'reservationExpiresAt')::bigint then raise exception 'expired'; end if;
  if not (
    (p_actor=d.buyer_id and old_stage in ('destination','quote','tax','payment') and next_stage='quote') or
    (p_actor=d.seller_id and old_stage='quote' and next_stage='quote') or
    (p_actor=d.seller_id and old_stage in ('quote','tax','payment') and next_stage='tax') or
    (p_actor=d.buyer_id and old_stage='tax' and next_stage in ('tax','payment'))
  ) then raise exception 'unsupported transition'; end if;
  if next_stage in ('payment','checkout_pending') and (
    coalesce((p_next#>>'{rate,cents}')::integer,0)<=0 or p_next#>>'{tax,calculationId}' is null
    or p_next->>'totalCents' is null or (p_next->>'totalCents')::bigint<>(p_next->>'itemCents')::bigint+(p_next#>>'{rate,cents}')::bigint+(p_next#>>'{tax,cents}')::bigint
  ) then raise exception 'invalid total'; end if;
  if p_address is not null and (p_actor<>d.buyer_id or next_stage not in ('quote','tax','payment')) then raise exception 'invalid address update'; end if;
  update public.market_manual_postage_deals set state=p_next,address_ciphertext=case when p_next#>>'{destination,addressRef}' is null then null else coalesce(p_address,address_ciphertext) end where offer_id=p_offer;
  return p_next;
end $$;
revoke all on function public.market_manual_reserve(text,uuid,uuid,integer) from public,anon,authenticated,service_role;
revoke all on function public.market_manual_advance(text,uuid,uuid,integer,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.market_manual_reserve(text,uuid,uuid,integer) to service_role;
grant execute on function public.market_manual_advance(text,uuid,uuid,integer,jsonb,text) to service_role;

-- Buy Now holds the listing then creates exactly one private reservation. No payable order.
create function public.market_manual_buy_now(p_tenant text,p_listing uuid,p_buyer uuid)
returns jsonb language plpgsql set search_path='' as $$
declare l public.market_listings%rowtype; d public.market_manual_postage_deals%rowtype; oid uuid; fee integer;
begin
 select * into l from public.market_listings where tenant_slug=p_tenant and id=p_listing for update;
 if not found or l.seller_id=p_buyer or l.status<>'active' or l.listing_type<>'sell' or coalesce(l.price_cents,0)<2500 then raise exception 'unavailable'; end if;
 select d0.* into d from public.market_manual_postage_deals d0 join public.market_offers o on o.id=d0.offer_id
 where d0.tenant_slug=p_tenant and d0.listing_id=p_listing and d0.buyer_id=p_buyer and o.manual_buy_now
 and d0.state->>'stage' not in ('expired','completed','payout_recorded','refunded','disputed');
 if found then return d.state; end if;
 if l.locked_buyer_id is not null or exists(select 1 from public.market_listing_sizes where listing_id=p_listing)
 or exists(select 1 from public.market_offers where tenant_slug=p_tenant and listing_id=p_listing and buyer_id=p_buyer and status='pending')
 then raise exception 'unavailable'; end if;
 oid:=gen_random_uuid();
 fee:=round(l.price_cents::numeric * .07)::integer;
 insert into public.market_offers(id,tenant_slug,listing_id,buyer_id,offer_type,amount_cents,status,expires_at,postage_policy,manual_buy_now)
 values(oid,p_tenant,p_listing,p_buyer,'cash',l.price_cents,'pending',clock_timestamp()+interval '24 hours','manual-v1',true);
 return public.market_manual_reserve(p_tenant,oid,l.seller_id,fee);
end $$;
revoke all on function public.market_manual_buy_now(text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.market_manual_buy_now(text,uuid,uuid) to service_role;
