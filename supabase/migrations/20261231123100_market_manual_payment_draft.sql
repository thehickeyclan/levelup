-- STAGED ONLY; no production migration. New private order ledger, deliberately separate
-- from legacy market_orders/webhooks/cleanup so old terms cannot be repriced.
create table public.market_manual_payment_orders (
 id uuid primary key default gen_random_uuid(), offer_id uuid not null unique references public.market_manual_postage_deals(offer_id),
 tenant_slug text not null, buyer_id uuid not null, seller_id uuid not null,
 item_cents integer not null check(item_cents>0), postage_cents integer not null check(postage_cents>0),
 tax_cents integer not null check(tax_cents>=0), fee_cents integer not null check(fee_cents>=0),
 total_cents integer not null, seller_proceeds_cents integer not null,
 tax_calculation_id text not null, confirmed_revision integer not null, expires_at timestamptz not null,
 status text not null default 'pending_payment' check(status in ('pending_payment','paid','shipped','delivered','completed','refunded','disputed','expired')),
 session_id text unique, payment_id text unique, tax_transaction_id text unique, tax_reversal_id text unique,
 tracking_number text, created_at timestamptz not null default now(),
 check(total_cents::bigint=item_cents::bigint+postage_cents+tax_cents),
 check(seller_proceeds_cents::bigint=item_cents::bigint-fee_cents+postage_cents and fee_cents<=item_cents),
 check(buyer_id<>seller_id)
);
create table public.market_manual_payment_events (
 event_id text primary key, order_id uuid not null references public.market_manual_payment_orders(id),
 kind text not null, created_at timestamptz not null default now()
);
alter table public.market_manual_payment_orders enable row level security;
alter table public.market_manual_payment_events enable row level security;
revoke all on public.market_manual_payment_orders, public.market_manual_payment_events from public,anon,authenticated,service_role;
grant select,insert,update on public.market_manual_payment_orders to service_role;
grant select,insert on public.market_manual_payment_events to service_role;

-- Only this RPC can create the canonical private payable order. Row locks match the reservation RPC.
create function public.market_manual_prepare_payment(p_tenant text,p_offer uuid,p_buyer uuid,p_revision integer,p_total integer)
returns jsonb language plpgsql set search_path='' as $$
declare d public.market_manual_postage_deals%rowtype; l public.market_listings%rowtype; o public.market_manual_payment_orders%rowtype; s jsonb; now_ms bigint; cutoff bigint;
begin
 select * into d from public.market_manual_postage_deals where tenant_slug=p_tenant and offer_id=p_offer and buyer_id=p_buyer;
 if not found then raise exception 'unavailable'; end if;
 select * into l from public.market_listings where tenant_slug=p_tenant and id=d.listing_id for update;
 select * into d from public.market_manual_postage_deals where tenant_slug=p_tenant and offer_id=p_offer for update;
 s:=d.state;
 now_ms:=floor(extract(epoch from clock_timestamp())*1000);
 cutoff:=least((s->>'deadline')::bigint,(s->>'reservationExpiresAt')::bigint,
               (s#>>'{rate,expiresAt}')::bigint,(s#>>'{tax,expiresAt}')::bigint);
 if s->>'reservationExpiresAt' is null or s->>'deadline' is null or s#>>'{rate,expiresAt}' is null
    or s#>>'{tax,expiresAt}' is null or cutoff<=now_ms then raise exception 'review final total'; end if;
 if l.locked_buyer_id is distinct from d.buyer_id or l.locked_at is distinct from d.locked_at then raise exception 'reservation unavailable'; end if;
 select * into o from public.market_manual_payment_orders where offer_id=p_offer and tenant_slug=p_tenant;
 if found then
   if o.confirmed_revision=p_revision and o.total_cents=p_total and o.status='pending_payment' and o.expires_at>clock_timestamp() and o.expires_at=to_timestamp(cutoff::numeric/1000) then return s; end if;
   raise exception 'already confirmed or unavailable';
 end if;
 if s->>'stage' is distinct from 'payment' or p_revision is null or (s->>'revision')::integer is distinct from p_revision
 or nullif(btrim(s#>>'{destination,addressRef}'),'') is null or nullif(btrim(s#>>'{tax,calculationId}'),'') is null or (s->>'totalCents')::integer is distinct from p_total
 or cutoff<now_ms+31*60*1000
 or s#>>'{tax,addressRef}' is distinct from s#>>'{destination,addressRef}' or d.address_ciphertext is null
 or coalesce((s#>>'{rate,cents}')::integer,0)<=0 or s#>>'{tax,calculationId}' is null
 or (s#>>'{tax,itemCents}')::integer is distinct from (s->>'itemCents')::integer
 or (s#>>'{tax,postageCents}')::integer is distinct from (s#>>'{rate,cents}')::integer
 then raise exception 'review final total'; end if;
 insert into public.market_manual_payment_orders(offer_id,tenant_slug,buyer_id,seller_id,item_cents,postage_cents,tax_cents,fee_cents,total_cents,seller_proceeds_cents,tax_calculation_id,confirmed_revision,expires_at)
 values(p_offer,p_tenant,p_buyer,d.seller_id,(s->>'itemCents')::integer,(s#>>'{rate,cents}')::integer,(s#>>'{tax,cents}')::integer,(s->>'platformFeeCents')::integer,p_total,
 (s->>'itemCents')::integer-(s->>'platformFeeCents')::integer+(s#>>'{rate,cents}')::integer,s#>>'{tax,calculationId}',p_revision,to_timestamp(cutoff::numeric/1000))
 returning * into o;
 s:=s||jsonb_build_object('deadline',cutoff,'orderId',o.id,'stage','checkout_pending','revision',p_revision+1);
 update public.market_manual_postage_deals set state=s where offer_id=p_offer;
 return s;
end $$;

create function public.market_manual_attach_session(p_tenant text,p_offer uuid,p_order uuid,p_session text)
returns jsonb language plpgsql set search_path='' as $$
declare d public.market_manual_postage_deals%rowtype; o public.market_manual_payment_orders%rowtype; s jsonb;
begin
 select * into d from public.market_manual_postage_deals where tenant_slug=p_tenant and offer_id=p_offer for update;
 if not found then raise exception 'unavailable'; end if;
 select * into o from public.market_manual_payment_orders where tenant_slug=p_tenant and id=p_order and offer_id=p_offer for update;
 if not found or o.status<>'pending_payment' or o.expires_at<=clock_timestamp() or p_session is null or p_session !~ '^cs_test_[A-Za-z0-9]+$' or (o.session_id is not null and o.session_id<>p_session) then raise exception 'unavailable'; end if;
 s:=d.state||jsonb_build_object('sessionId',p_session);
 update public.market_manual_payment_orders set session_id=p_session where id=p_order;
 update public.market_manual_postage_deals set state=s where offer_id=p_offer;
 return s;
end $$;

-- Provider reconciliation is service-only. The caller must verify Stripe signature, retrieve
-- the exact sandbox session/charge and tax transaction, NOT trust client data.
create function public.market_manual_provider_event(p_tenant text,p_offer uuid,p_order uuid,p_event text,p_kind text,p_session text,p_payment text,p_total integer,p_tax_ref text)
returns jsonb language plpgsql set search_path='' as $$
declare d public.market_manual_postage_deals%rowtype; o public.market_manual_payment_orders%rowtype; l public.market_listings%rowtype; s jsonb; prior public.market_manual_payment_events%rowtype;
begin
 select * into d from public.market_manual_postage_deals where tenant_slug=p_tenant and offer_id=p_offer;
 if not found then raise exception 'unavailable'; end if;
 select * into l from public.market_listings where tenant_slug=p_tenant and id=d.listing_id for update;
 select * into d from public.market_manual_postage_deals where tenant_slug=p_tenant and offer_id=p_offer for update;
 select * into o from public.market_manual_payment_orders where tenant_slug=p_tenant and id=p_order and offer_id=p_offer for update;
 if not found or o.session_id is distinct from p_session or p_session is null or p_session !~ '^cs_test_[A-Za-z0-9]+$' or o.total_cents is distinct from p_total or p_event is null then raise exception 'mismatch'; end if;
 s:=d.state;
 select * into prior from public.market_manual_payment_events where event_id=p_event;
 if p_kind='refunded' and o.tax_reversal_id is not null and o.tax_reversal_id is distinct from p_tax_ref then
   raise exception 'conflicting tax reversal';
 end if;
 if found then
   if prior.order_id<>p_order or prior.kind<>p_kind then raise exception 'event conflict'; end if;
   return s;
 end if;
 if p_kind='paid' then
   if o.payment_id=p_payment and o.tax_transaction_id=p_tax_ref and o.status in ('paid','shipped','delivered','completed','refunded','disputed') then return s; end if;
   if o.status<>'pending_payment' or p_payment is null or p_payment !~ '^pi_[A-Za-z0-9]+$' or p_tax_ref is null or p_tax_ref !~ '^tax_[A-Za-z0-9_]+$' or l.locked_buyer_id is distinct from d.buyer_id or l.locked_at is distinct from d.locked_at then raise exception 'payment requires review'; end if;
   update public.market_manual_payment_orders set status='paid',payment_id=p_payment,tax_transaction_id=p_tax_ref where id=p_order;
   s:=s||jsonb_build_object('stage','paid','paymentId',p_payment,'revision',(s->>'revision')::integer+1);
 elsif p_kind='expired' then
   if o.status='expired' then return s; end if;
   if o.status<>'pending_payment' or o.payment_id is not null or o.expires_at>clock_timestamp() or p_payment is not null or l.locked_buyer_id is distinct from d.buyer_id or l.locked_at is distinct from d.locked_at then raise exception 'expiry requires review'; end if;
   update public.market_manual_payment_orders set status='expired' where id=p_order;
   s:=s||jsonb_build_object('stage','expired','revision',(s->>'revision')::integer+1);
 elsif p_kind='refunded' or p_kind='disputed' then
   if o.status=p_kind and o.payment_id=p_payment then return s; end if;
   if o.status not in ('paid','shipped','delivered','completed','disputed') or o.payment_id is distinct from p_payment or (p_kind='refunded' and (p_tax_ref is null or p_tax_ref !~ '^tax_[A-Za-z0-9_]+$')) then raise exception 'refund/dispute requires review'; end if;
   update public.market_manual_payment_orders set status=p_kind,tax_reversal_id=case when p_kind='refunded' then p_tax_ref else tax_reversal_id end where id=p_order;
   s:=s||jsonb_build_object('stage',p_kind,'revision',(s->>'revision')::integer+1);
 else raise exception 'unsupported event'; end if;
 insert into public.market_manual_payment_events(event_id,order_id,kind) values(p_event,p_order,p_kind);
 update public.market_manual_postage_deals set state=s,address_ciphertext=case when p_kind='expired' then null else address_ciphertext end where offer_id=p_offer;
 if p_kind='expired' then update public.market_listings set locked_buyer_id=null,locked_at=null where id=d.listing_id and tenant_slug=p_tenant; end if;
 -- Refund/dispute deliberately never relists a shipped pair. Explicit ops review needed.
 return s;
end $$;

create function public.market_manual_fulfill(p_tenant text,p_offer uuid,p_actor uuid,p_revision integer,p_action text,p_tracking text default null)
returns jsonb language plpgsql set search_path='' as $$
declare d public.market_manual_postage_deals%rowtype; o public.market_manual_payment_orders%rowtype; l public.market_listings%rowtype; s jsonb; next_stage text;
begin
 select * into d from public.market_manual_postage_deals where tenant_slug=p_tenant and offer_id=p_offer;
 if not found then raise exception 'unavailable'; end if;
 select * into l from public.market_listings where tenant_slug=p_tenant and id=d.listing_id for update;
 select * into d from public.market_manual_postage_deals where tenant_slug=p_tenant and offer_id=p_offer for update;
 select * into o from public.market_manual_payment_orders where tenant_slug=p_tenant and offer_id=p_offer for update;
 s:=d.state;
 if not found or o.payment_id is null or p_revision is null or (s->>'revision')::integer is distinct from p_revision or l.locked_buyer_id is distinct from d.buyer_id or l.locked_at is distinct from d.locked_at then raise exception 'unavailable'; end if;
 if p_action='ship' and p_actor=d.seller_id and o.status='paid' and p_tracking ~ '^[A-Za-z0-9-]{6,60}$' then
   next_stage:='shipped'; s:=s||jsonb_build_object('tracking',jsonb_build_object('carrier',s#>>'{rate,carrier}','number',p_tracking));
 elsif p_action='receipt' and p_actor=d.buyer_id and o.status in ('shipped','delivered') then
   -- Explicit buyer confirmation is a receipt, not carrier-generated delivery evidence.
   next_stage:='completed'; s:=s||jsonb_build_object('receiptSource','buyer-confirmed');
 else raise exception 'unavailable'; end if;
 update public.market_manual_payment_orders set status=next_stage,tracking_number=case when next_stage='shipped' then p_tracking else tracking_number end where id=o.id;
 s:=s||jsonb_build_object('stage',next_stage,'revision',p_revision+1);
 update public.market_manual_postage_deals set state=s,address_ciphertext=case when next_stage='completed' then null else address_ciphertext end where offer_id=p_offer;
 if next_stage='completed' then update public.market_listings set status='sold',locked_buyer_id=null,locked_at=null where id=d.listing_id and tenant_slug=p_tenant; end if;
 return s;
end $$;

revoke all on function public.market_manual_prepare_payment(text,uuid,uuid,integer,integer), public.market_manual_attach_session(text,uuid,uuid,text), public.market_manual_provider_event(text,uuid,uuid,text,text,text,text,integer,text), public.market_manual_fulfill(text,uuid,uuid,integer,text,text) from public,anon,authenticated,service_role;
grant execute on function public.market_manual_prepare_payment(text,uuid,uuid,integer,integer), public.market_manual_attach_session(text,uuid,uuid,text), public.market_manual_provider_event(text,uuid,uuid,text,text,text,text,integer,text), public.market_manual_fulfill(text,uuid,uuid,integer,text,text) to service_role;

create function public.market_manual_expire_unpaid(p_tenant text,p_limit integer default 50)
returns integer language plpgsql set search_path='' as $$
declare d record; s jsonb; count_expired integer:=0;
begin
 if p_limit<1 or p_limit>100 then raise exception 'invalid batch'; end if;
 for d in select offer_id,buyer_id,state from public.market_manual_postage_deals
  where tenant_slug=p_tenant and state->>'stage' in ('destination','quote','tax','payment')
  and (state->>'deadline')::bigint<=floor(extract(epoch from clock_timestamp())*1000) order by locked_at limit p_limit
 loop
  begin
   s:=d.state||jsonb_build_object('stage','expired','revision',(d.state->>'revision')::integer+1);
   perform public.market_manual_advance(p_tenant,d.offer_id,d.buyer_id,(d.state->>'revision')::integer,s,null);
   count_expired:=count_expired+1;
  exception when raise_exception then
   -- Changed reservation or checkout won the lock. Never clear uncertain payment.
   continue;
  end;
 end loop; return count_expired;
end $$;
revoke all on function public.market_manual_expire_unpaid(text,integer) from public,anon,authenticated,service_role;
grant execute on function public.market_manual_expire_unpaid(text,integer) to service_role;
