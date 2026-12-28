begin;
alter table public.market_trades drop constraint market_trades_status_check,
 add constraint market_trades_status_check check (status in
 ('pending','receiver_accepted','fees_pending','shipping','disputed','completed','rejected','cancelled','expired')),
 add column fulfillment jsonb not null default '{}',
 add column revision integer not null default 0;
create table public.market_collector (
 id uuid primary key default gen_random_uuid(), tenant_slug text not null,
 owner_id uuid not null references auth.users on delete cascade,
 kind text not null check(kind in ('want','pin','size','private','active','miss')),
 key text not null, details jsonb not null default '{}',
 created_at timestamptz not null default now(), unique(tenant_slug,owner_id,kind,key)
);
alter table public.market_collector enable row level security;
revoke all on public.market_collector from public, anon, authenticated;
create index collector_by_kind on public.market_collector(tenant_slug,kind,created_at);
create view public.market_stock with (security_invoker=true) as
select l.id,l.tenant_slug,l.created_at,l.listing_type,l.brand,l.model,l.condition,l.wear_state,l.price_cents,l.rarity,l.color_family,
 lower(concat_ws(' ',l.brand,l.model,l.title,l.colorway)) as words,
 coalesce(s.sizes,array[l.size::numeric]) as sizes,
 l.listing_type='sell' and l.price_cents>0 as buy,
 l.listing_type='trade' or (l.listing_type='sell' and l.open_to_trade) as swap,
 l.listing_type='vault' or (l.listing_type='sell' and l.price_cents is null) or (l.listing_type in ('sell','collection') and l.accepts_offers is not false) as offers
from public.market_listings l left join lateral (
 select case when count(*)>0 then coalesce(array_agg(size_us order by size_us) filter(where quantity>0),'{}') end sizes
 from public.market_listing_sizes where listing_id=l.id
) s on true
where l.status='active' and l.locked_buyer_id is null and coalesce(cardinality(s.sizes),1)>0;
revoke all on public.market_stock from public, anon,authenticated;
create function public.guild_sync_swap() returns trigger language plpgsql
set search_path = pg_catalog, public as $$
declare n int; leg jsonb := new.fulfillment->'receiver';
begin
 -- Old webhook workers may finish during rollout. Never infer shipment or receipts.
 if old.status in ('fees_pending','completed') and new.status='completed'
  and old.revision=0 and new.revision=0 and old.fulfillment='{}' and new.fulfillment='{}'
  then return new; end if;
 if new.status='shipping' and old.status='fees_pending' then
  if not (new.initiator_fee_paid and new.receiver_fee_paid) then raise exception 'Fees pending'; end if;
  update public.market_listings set status='traded',locked_buyer_id=null,locked_at=null
   where tenant_slug=new.tenant_slug and status='active' and locked_buyer_id=new.initiator_id
   and ((id=new.initiator_listing_id and seller_id=new.initiator_id)
     or (id=new.receiver_listing_id and seller_id=new.receiver_id));
  get diagnostics n = row_count;
  if n<>2 then raise exception 'Trade inventory changed'; end if;
 end if;
 if new.status='completed' and (new.fulfillment#>>'{initiator,received}' is null
    or new.fulfillment#>>'{receiver,received}' is null) then raise exception 'Receipts missing'; end if;
 if new.boot_amount_cents>0 and new.status in ('shipping','completed','disputed') then
  update public.market_orders o set
   status=case when new.status in ('completed','disputed') then new.status
    when leg is not null then 'shipped' else 'paid' end,
   tracking_number=coalesce(leg->>'tracking',o.tracking_number),
   shipping_carrier=coalesce(leg->>'carrier',o.shipping_carrier),
   shipped_at=coalesce(o.shipped_at,(leg->>'added')::timestamptz),
   delivered_at=case when new.status='completed' then now() else o.delivered_at end
  from public.market_offers f where f.tenant_slug=new.tenant_slug and f.accepted_trade_id=new.id
   and f.status='accepted' and o.id=f.accepted_order_id and o.tenant_slug=new.tenant_slug
   and o.buyer_id=new.initiator_id and o.seller_id=new.receiver_id and o.listing_id=new.receiver_listing_id
   and o.status in ('paid','shipped');
  get diagnostics n = row_count;
  if new.status<>'disputed' and n<>1 then raise exception 'Check linked order'; end if;
 end if;
 return new;
end $$;
create trigger guild_sync_swap after update of status,fulfillment on public.market_trades
 for each row execute function public.guild_sync_swap();
create function public.guild_hold_swap() returns trigger language plpgsql
set search_path = pg_catalog, public as $$
begin
 update public.market_trades t set status='disputed',revision=revision+1
 from public.market_offers f where f.tenant_slug=new.tenant_slug and f.accepted_order_id=new.id
 and t.tenant_slug=new.tenant_slug and t.id=f.accepted_trade_id and t.boot_amount_cents>0
 and t.status in ('fees_pending','shipping','completed');
 return new;
end $$;
create trigger guild_hold_swap after update of status on public.market_orders
 for each row when (new.status in ('disputed','refunded','cancelled') and old.status<>new.status
  and not (old.status='pending_payment' and new.status='cancelled'))
 execute function public.guild_hold_swap();
revoke all on function public.guild_sync_swap(),public.guild_hold_swap() from public,anon,authenticated;
commit;
