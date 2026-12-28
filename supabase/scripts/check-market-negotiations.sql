-- Owner preflight for #28. Run with full catalog and row visibility in the Guild project.
-- Read-only snapshot across tenants. Returns counts and schema indicators only.
-- A partial install or in-flight activity requires review. Never auto-cancel existing deals.
select
  (select count(*) from (
    select 1 from public.market_offers where status = 'pending'
    group by tenant_slug, listing_id, buyer_id having count(*) > 1
  ) d) as duplicate_pending_groups,
  (select count(*) from public.market_orders
    where status = 'pending_payment') as unpaid_orders,
  (select count(*) from public.market_trades
    where status in ('pending','receiver_accepted','fees_pending','shipping','disputed')) as open_trades,
  (select count(*) from public.market_listings
    where locked_buyer_id is not null or locked_at is not null) as reservations,
  (select count(*) from pg_trigger
    where tgenabled in ('O','A') and (tgrelid,tgname) in (
      ('public.market_trades'::regclass,'guild_sync_swap'),
      ('public.market_orders'::regclass,'guild_hold_swap')
    )) as collector_triggers,
  (select count(*) from pg_policies where schemaname = 'public'
    and permissive = 'RESTRICTIVE' and (tablename,policyname) in (
      ('guild_threads','listing_dm_server_create'),
      ('guild_messages','listing_dm_server_send'),
      ('guild_threads','listing_dm_participant_threads'),
      ('guild_messages','listing_dm_participant_messages')
    )) as dm_policies,
  to_regclass('public.market_offer_minimums') is not null as minimums_table_exists,
  to_regclass('public.market_one_open_offer') is not null as offer_index_exists;
