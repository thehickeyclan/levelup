-- Empty result is necessary, never sufficient. Inspect only catalog metadata.
begin read only;
set local statement_timeout='5s';
set local lock_timeout='1s';
with required(tbl,cols) as (values
 ('market_offers','id tenant_slug listing_id buyer_id offer_type amount_cents status expires_at accepted_order_id accepted_trade_id'),
 ('market_listings','id tenant_slug seller_id listing_type status accepts_offers price_cents locked_at locked_buyer_id'),
 ('market_listing_sizes','listing_id')
), cols as (select tbl,unnest(string_to_array(cols,' ')) col from required)
select 'missing: '||tbl||'.'||col as stop_reason from cols
where not exists(select from information_schema.columns where table_schema='public' and table_name=tbl and column_name=col)
union all select 'existing: '||column_name from information_schema.columns
 where table_schema='public' and table_name='market_offers' and column_name in ('postage_policy','manual_buy_now')
union all select 'existing relation: '||relname from pg_class where relnamespace='public'::regnamespace and relname ~ '^market_manual_'
union all select 'existing function: '||proname from pg_proc where pronamespace='public'::regnamespace and proname ~ '^market_manual_'
union all select 'existing guard: '||tgname from pg_trigger where tgname ~ '^market_manual_' and not tgisinternal
union all select 'missing role: '||r from unnest(array['anon','authenticated','service_role']) r where not exists(select from pg_roles where rolname=r)
order by 1;
rollback;
