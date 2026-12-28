begin;
alter table public.market_offers add column if not exists revisions jsonb not null default '[]'::jsonb;
create unique index if not exists market_one_open_offer on public.market_offers(tenant_slug,listing_id,buyer_id) where status='pending';
create table if not exists public.market_offer_minimums (
  listing_id uuid primary key references public.market_listings(id) on delete cascade,
  tenant_slug text not null, seller_id uuid not null,
  cents integer check (cents >= 100)
);
alter table public.market_offer_minimums enable row level security;
revoke all on public.market_offer_minimums from public,anon,authenticated;
create policy gm_offer_create on public.guild_threads as restrictive for insert to anon,authenticated with check(thread_type<>'offer' and offer_id is null);
create policy gm_offer_send on public.guild_messages as restrictive for insert to anon,authenticated with check(exists(select from public.guild_threads t where t.id=thread_id and t.thread_type<>'offer'));
create policy gm_offer_read on public.guild_threads as restrictive for select to anon,authenticated using(thread_type<>'offer' or (not is_public and cardinality(participant_ids)=2 and auth.uid()=any(participant_ids)));
create policy gm_message_read on public.guild_messages as restrictive for select to anon,authenticated using(exists(select from public.guild_threads t where t.id=thread_id));
create policy gm_photo_read on public.market_listing_images as restrictive for select to anon,authenticated using(exists(select from public.market_listings l where l.id=listing_id and (l.seller_id=auth.uid() or l.status in ('active','sold','traded'))));
create policy gm_feed_read on public.activity_posts as restrictive for select to anon,authenticated using(market_listing_id is null or exists(select from public.market_listings l where l.id=market_listing_id and l.status='active'));

create function public.gm_accept(p_tenant text,p_id uuid,p_actor uuid,p_version timestamptz,p_fee int,p_size numeric)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,public as $$
declare o market_offers; l market_listings; b uuid; r uuid; a uuid; t uuid; n int; stamp timestamptz:=date_trunc('milliseconds',clock_timestamp());
begin
 select * into strict o from market_offers where id=p_id and tenant_slug=p_tenant and status='pending' and expires_at=p_version and expires_at>stamp for update;
 b:=o.buyer_id;
 perform 1 from market_listings where id in(o.listing_id,o.trade_listing_id) order by id for update;
 select * into strict l from market_listings where id=o.listing_id and tenant_slug=p_tenant and status='active' and locked_buyer_id is null;
 if p_actor is distinct from (case when jsonb_array_length(o.revisions)%2=1 then b else l.seller_id end) or b=l.seller_id or o.expires_at<=clock_timestamp()
 or exists(select from guild_message_blocks where blocker_id in(b,l.seller_id) and blocked_id in(b,l.seller_id)) then raise exception 'Offer changed'; end if;
 if (o.trade_listing_id is null)<>(o.offer_type='cash') or (o.amount_cents is null)<>(o.offer_type='trade') then raise exception 'Invalid offer'; end if;
 perform 1 from market_listing_sizes where listing_id in(o.listing_id,o.trade_listing_id) order by listing_id,size_us for update;
 if o.trade_listing_id is not null then
  if not (l.listing_type='trade' or (l.listing_type='sell' and coalesce(l.open_to_trade,false)))
   or exists(select from market_listing_sizes where listing_id in(l.id,o.trade_listing_id) group by listing_id having sum(quantity)<>1)
   or not exists(select from market_listings where id=o.trade_listing_id and tenant_slug=p_tenant and seller_id=b and status='active' and locked_buyer_id is null) then raise exception 'Unavailable'; end if;
  insert into market_trades(tenant_slug,initiator_id,receiver_id,initiator_listing_id,receiver_listing_id,boot_amount_cents,status,expires_at,message)
   values(p_tenant,b,l.seller_id,o.trade_listing_id,l.id,coalesce(o.amount_cents,0),'receiver_accepted',stamp+interval '72 hours',o.message) returning id into t;
 end if;
 if o.amount_cents is not null then
  if l.listing_type='trade' or l.accepts_offers is false or o.amount_cents<100 or p_fee not between 0 and o.amount_cents
   or (t is null and exists(select from market_offer_minimums where listing_id=l.id and seller_id=l.seller_id and tenant_slug=p_tenant and cents>o.amount_cents)) then raise exception 'Invalid terms'; end if;
  if exists(select from market_listing_sizes where listing_id=l.id) then
   update market_listing_sizes set quantity=quantity-1 where listing_id=l.id and size_us=p_size and quantity>0;
   if not found then raise exception 'Size unavailable'; end if;
  elsif p_size is not null then raise exception 'Size changed'; end if;
  select case when u.role='youth_wrestler' then coalesce(y.parent_id,u.id) else u.id end into strict r from users u left join youth_wrestlers y on y.id=u.id where u.id=l.seller_id;
  insert into market_orders(tenant_slug,listing_id,buyer_id,seller_id,payout_recipient_id,amount_cents,shipping_cents,platform_fee_cents,seller_payout_cents,created_at,status,seller_condition,size_us,ai_condition_grade,ai_condition_score)
   select p_tenant,l.id,b,l.seller_id,r,o.amount_cents,coalesce(l.shipping_cents,0),p_fee,o.amount_cents-p_fee+coalesce(l.shipping_cents,0),stamp,'pending_payment',l.condition,p_size,x.condition_grade_suggested,x.condition_score from (values(1)) v(i) left join market_ai_analysis x on x.listing_id=l.id returning id into a;
 end if;
 update market_listings set locked_buyer_id=b,locked_at=stamp where id in(l.id,o.trade_listing_id) and locked_buyer_id is null and status='active' and tenant_slug=p_tenant;
 get diagnostics n=row_count;
 if n<>(case when t is null then 1 else 2 end) then raise exception 'Unavailable'; end if;
 update market_offers set status='accepted',accepted_order_id=a,accepted_trade_id=t where id=o.id;
 return jsonb_build_object('orderId',a,'tradeId',t);
end $$;
revoke all on function public.gm_accept(text,uuid,uuid,timestamptz,int,numeric) from public,anon,authenticated;
create function public.gm_availability(t text,s uuid,i uuid,previous text,settings jsonb,minimum int)
returns public.market_listings language plpgsql security invoker set search_path=pg_catalog,public as $$
declare l market_listings;
begin
 select * into strict l from market_listings where tenant_slug=t and id=i and seller_id=s and status=previous and locked_buyer_id is null for update;
 if previous not in ('active','archived') or settings->>'status' not in ('active','archived') or exists(select from market_offers where (listing_id=i or trade_listing_id=i) and status='pending' and expires_at>now()) then raise exception 'Resolve pending offers first'; end if;
 insert into market_offer_minimums(listing_id,tenant_slug,seller_id,cents) values(i,t,s,minimum) on conflict(listing_id) do update set cents=excluded.cents,seller_id=s,tenant_slug=t;
 update market_listings set price_cents=(settings->>'price_cents')::int,shipping_cents=coalesce((settings->>'shipping_cents')::int,shipping_cents),listing_type=settings->>'listing_type',accepts_offers=(settings->>'accepts_offers')::boolean,open_to_trade=(settings->>'open_to_trade')::boolean,status=settings->>'status' where id=i returning * into strict l;
 return l;
end $$;
revoke all on function public.gm_availability(text,uuid,uuid,text,jsonb,int) from public,anon,authenticated;
create function public.gm_validate_offer() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
declare l market_listings;
begin
 perform 1 from market_listings where id in(new.listing_id,new.trade_listing_id) order by id for update;
 select * into strict l from market_listings where id=new.listing_id and tenant_slug=new.tenant_slug and status='active' and locked_buyer_id is null and seller_id<>new.buyer_id;
 if new.offer_type<>'trade' and (l.listing_type='trade' or l.accepts_offers is false or (new.offer_type='cash' and exists(select from market_offer_minimums where listing_id=l.id and seller_id=l.seller_id and tenant_slug=l.tenant_slug and cents>new.amount_cents))) then raise exception 'Cash terms unavailable'; end if;
 if new.offer_type<>'cash' and (not (l.listing_type='trade' or (l.listing_type='sell' and coalesce(l.open_to_trade,false))) or not exists(select from market_listings where id=new.trade_listing_id and tenant_slug=new.tenant_slug and seller_id=new.buyer_id and status='active' and locked_buyer_id is null)) then raise exception 'Trade unavailable'; end if;
 return new;
end $$;
create trigger gm_offer_check before insert or update of amount_cents on public.market_offers for each row execute function public.gm_validate_offer();
create function public.gm_terms_guard() returns trigger language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 if current_user in ('anon','authenticated') and (old.locked_buyer_id is not null or new.locked_buyer_id is not null or old.locked_at is distinct from new.locked_at) then raise exception 'Checkout only'; end if;
 if old.status='active' and (current_user in ('anon','authenticated') or new.status not in ('sold','traded')) and
 (old.shipping_cents,old.price_cents,old.condition,old.size,old.seller_id,old.listing_type,old.status,old.accepts_offers,old.open_to_trade,old.model,old.brand,old.wear_state)
 is distinct from (new.shipping_cents,new.price_cents,new.condition,new.size,new.seller_id,new.listing_type,new.status,new.accepts_offers,new.open_to_trade,new.model,new.brand,new.wear_state)
 and exists(select from market_offers where (listing_id=old.id or trade_listing_id=old.id) and status='pending' and expires_at>now())
 and not (old.locked_buyer_id is not null and new.locked_buyer_id is null and current_user not in ('anon','authenticated'))
 then raise exception 'Resolve open offers before editing terms'; end if;
 return new;
end $$;
create trigger gm_terms before update on public.market_listings for each row execute function public.gm_terms_guard();
create function public.gm_receipts() returns trigger language plpgsql as $$
begin
 if new.status='completed' and old.status<>'completed' and (old.status<>'shipping' or new.fulfillment#>>'{initiator,received}' is null or new.fulfillment#>>'{receiver,received}' is null) then raise exception 'Both receipts required'; end if;
 return new;
end $$;
create trigger gm_two_receipts before update of status on public.market_trades for each row execute function public.gm_receipts();
create policy gm_offer_parties on public.market_offers as restrictive for select to anon,authenticated using(buyer_id=auth.uid() or exists(select from public.market_listings l where l.id=listing_id and l.seller_id=auth.uid()));
create function public.gm_sizes(t text,s uuid,i uuid,stock jsonb)
returns setof public.market_listing_sizes language plpgsql security invoker set search_path=pg_catalog,public as $$
begin
 perform 1 from market_listings where id=i and seller_id=s and tenant_slug=t and status in ('draft','active','archived') and locked_buyer_id is null and wear_state in ('bnib','new_no_box') for update;
 if not found or jsonb_array_length(stock) not between 1 and 100 or exists(select from market_offers where (listing_id=i or trade_listing_id=i) and status='pending' and expires_at>now()) then raise exception 'Cannot change inventory'; end if;
 delete from market_listing_sizes where listing_id=i;
 return query insert into market_listing_sizes(listing_id,size_us,quantity)
 select i,x.size_us,x.quantity from jsonb_to_recordset(stock) x(size_us numeric,quantity int)
 where x.size_us>0 and x.size_us<=20 and x.quantity>0 returning *;
 if not found then raise exception 'Invalid inventory'; end if;
 update market_listings set size=(select min(size_us) from market_listing_sizes where listing_id=i) where id=i;
end $$;
revoke all on function public.gm_sizes(text,uuid,uuid,jsonb) from public,anon,authenticated;
create policy gm_stock_insert on public.market_listing_sizes as restrictive for insert to anon,authenticated with check(false);
create policy gm_stock_update on public.market_listing_sizes as restrictive for update to anon,authenticated using(false);
create policy gm_stock_delete on public.market_listing_sizes as restrictive for delete to anon,authenticated using(false);
commit;
