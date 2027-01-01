-- Ledger only. No jobs, provider calls, flags, writes to historical deals or payouts.
-- The trusted worker must verify recipient eligibility, charge and provider evidence.
create table public.market_manual_settlements (
  order_id uuid primary key references public.market_manual_payment_orders(id),
  seller_id uuid not null,
  account_ref text not null check(account_ref ~ '^acct_[A-Za-z0-9]+$'),
  charge_ref text not null unique check(charge_ref ~ '^ch_[A-Za-z0-9]+$'),
  payment_ref text not null unique,
  processor_cents integer not null check(processor_cents >= 0),
  total_cents integer not null,
  seller_cents integer not null check(seller_cents > 0),
  tax_cents integer not null check(tax_cents >= 0),
  fee_cents integer not null check(fee_cents > processor_cents),
  check(total_cents::bigint = seller_cents::bigint + tax_cents + fee_cents),
  created_at timestamptz not null default clock_timestamp()
);

-- Each operation has an immutable claim and one matching confirmation.
-- The claim UUID is the provider idempotency key. A timeout never releases it.
create table public.market_manual_settlement_events (
  order_id uuid not null references public.market_manual_settlements(order_id),
  operation text not null check(operation in ('transfer','reversal','refund','tax_reversal')),
  phase text not null check(phase in ('claim','confirmed')),
  request_id uuid not null,
  provider_ref text unique,
  cents integer not null check(cents >= 0),
  recorded_at timestamptz not null default clock_timestamp(),
  primary key(order_id,operation,phase),
  unique(request_id,phase),
  check((phase='claim')=(provider_ref is null))
);
alter table public.market_manual_settlements enable row level security;
alter table public.market_manual_settlement_events enable row level security;
revoke all on public.market_manual_settlements, public.market_manual_settlement_events from public, anon, authenticated, service_role;
grant select on public.market_manual_settlements, public.market_manual_settlement_events to service_role;

-- A claim is single-consumer. Lost responses require read-only provider reconciliation.
-- No automatic retry of an unknown transfer, refund, dispute or partial reversal.
create function public.market_manual_settlement_step(
 p_order uuid, p_seller uuid, p_account text, p_charge text, p_payment text,
 p_processor integer, p_operation text, p_cents integer,
 p_request uuid default null, p_reference text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare
 o public.market_manual_payment_orders%rowtype;
 j public.market_manual_settlements%rowtype;
 e public.market_manual_settlement_events%rowtype;
 prior text; expected integer; token uuid;
begin
 select * into strict o from public.market_manual_payment_orders
 where id=p_order and tenant_slug='guild' for update;
 if o.seller_id is distinct from p_seller or o.payment_id is null or o.payment_id is distinct from p_payment
    or o.tax_transaction_id is null or o.tracking_number is null
    or o.fee_cents<>round(o.item_cents::numeric*0.07)::integer
    or o.item_cents<2500 or o.fee_cents<=p_processor
    or p_operation is null or p_operation not in ('transfer','reversal','refund','tax_reversal')
    or (p_request is null)<>(p_reference is null) then raise exception 'invalid settlement'; end if;
 if p_operation='tax_reversal' and p_reference is not null and o.tax_reversal_id is not null
    and o.tax_reversal_id is distinct from p_reference then raise exception 'conflicting tax reversal'; end if;
 expected:=case p_operation when 'refund' then o.total_cents when 'tax_reversal' then o.tax_cents else o.seller_proceeds_cents end;
 if expected is distinct from p_cents then raise exception 'partial or incorrect amount'; end if;
 if p_operation='transfer' and p_request is null then
   if o.status<>'completed' or not exists(
     select from public.market_manual_postage_deals d where d.offer_id=o.offer_id and d.tenant_slug='guild'
     and d.seller_id=o.seller_id and d.buyer_id=o.buyer_id and d.state->>'stage'='completed'
     and d.state->>'receiptSource'='buyer-confirmed'
   ) then raise exception 'receipt required'; end if;
   insert into public.market_manual_settlements(order_id,seller_id,account_ref,charge_ref,payment_ref,processor_cents,total_cents,seller_cents,tax_cents,fee_cents)
   values(o.id,o.seller_id,p_account,p_charge,p_payment,p_processor,o.total_cents,o.seller_proceeds_cents,o.tax_cents,o.fee_cents)
   on conflict(order_id) do nothing;
 end if;
 select * into strict j from public.market_manual_settlements where order_id=o.id;
 if (j.seller_id,j.account_ref,j.charge_ref,j.payment_ref,j.processor_cents,j.total_cents,j.seller_cents,j.tax_cents,j.fee_cents)
 is distinct from (p_seller,p_account,p_charge,p_payment,p_processor,o.total_cents,o.seller_proceeds_cents,o.tax_cents,o.fee_cents)
 then raise exception 'binding changed'; end if;
 if p_request is null then
   prior:=case p_operation when 'reversal' then 'transfer' when 'refund' then 'reversal' when 'tax_reversal' then 'refund' end;
   -- A verified refund webhook already reversed tax. Journal that exact
   -- reference under the order lock. Never issue a second provider request.
   if p_operation='tax_reversal' and o.status='refunded' and o.tax_reversal_id ~ '^tax_[A-Za-z0-9_]+$'
      and exists(select from public.market_manual_payment_events where order_id=o.id and kind='refunded')
      and exists(select from public.market_manual_settlement_events where order_id=o.id and operation='refund' and phase='confirmed') then
     select request_id into token from public.market_manual_settlement_events
       where order_id=o.id and operation='tax_reversal' and phase='claim';
     if not found then
       token:=gen_random_uuid();
       insert into public.market_manual_settlement_events(order_id,operation,phase,request_id,cents)
       values(o.id,p_operation,'claim',token,p_cents);
     end if;
     insert into public.market_manual_settlement_events(order_id,operation,phase,request_id,cents,provider_ref)
       values(o.id,p_operation,'confirmed',token,p_cents,o.tax_reversal_id)
       on conflict(order_id,operation,phase) do nothing;
     if not exists(select from public.market_manual_settlement_events where order_id=o.id and operation=p_operation
       and phase='confirmed' and provider_ref=o.tax_reversal_id and request_id=token)
       then raise exception 'conflicting tax reversal'; end if;
     return null;
   end if;
   if o.status<>'completed' or (prior is not null and not exists(
    select from public.market_manual_settlement_events where order_id=o.id and operation=prior and phase='confirmed'
   )) then raise exception 'blocked pending reconciliation'; end if;
   token:=gen_random_uuid();
   insert into public.market_manual_settlement_events(order_id,operation,phase,request_id,cents)
    values(o.id,p_operation,'claim',token,p_cents) on conflict(order_id,operation,phase) do nothing;
   if not found then return null; end if;
   return token;
 end if;
 select * into strict e from public.market_manual_settlement_events
  where order_id=o.id and operation=p_operation and phase='claim' and request_id=p_request;
 if p_reference !~ (case p_operation when 'transfer' then '^tr_[a-zA-Z0-9]+$'
  when 'reversal' then '^trr_[a-zA-Z0-9]+$' when 'refund' then '^re_[a-zA-Z0-9]+$'
  else '^tax_[a-zA-Z0-9_]+$' end)
 then raise exception 'invalid reference'; end if;
 insert into public.market_manual_settlement_events(order_id,operation,phase,request_id,cents,provider_ref)
 values(o.id,p_operation,'confirmed',e.request_id,p_cents,p_reference)
 on conflict(order_id,operation,phase) do nothing;
 if not found and not exists(select from public.market_manual_settlement_events
  where order_id=o.id and operation=p_operation and phase='confirmed' and provider_ref=p_reference and request_id=p_request)
 then raise exception 'conflicting confirmation'; end if;
 -- Pin the confirmed provider result before a late webhook can attach a different reversal.
 if p_operation='tax_reversal' and o.tax_reversal_id is null then
   update public.market_manual_payment_orders set tax_reversal_id=p_reference where id=o.id;
 end if;
 return p_request;
end $$;
revoke all on function public.market_manual_settlement_step(uuid,uuid,text,text,text,integer,text,integer,uuid,text) from public,anon,authenticated;
grant execute on function public.market_manual_settlement_step(uuid,uuid,text,text,text,integer,text,integer,uuid,text) to service_role;
