#!/usr/bin/env bash
set -euo pipefail
for cmd in initdb pg_ctl psql; do command -v "$cmd" >/dev/null || { echo "BLOCKED: $cmd missing; local disposable PostgreSQL binaries required" >&2; exit 77; }; done
tmp="$(mktemp -d)"
trap 'pg_ctl -D "$tmp/pg" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
mkdir "$tmp/socket"
initdb -D "$tmp/pg" --auth=trust --no-locale >/dev/null
pg_ctl -D "$tmp/pg" -o "-h '' -k $tmp/socket -p 55492" -l "$tmp/postgres.log" start >/dev/null
export PGHOST="$tmp/socket" PGPORT=55492 PGDATABASE=postgres
unset PGUSER PGOPTIONS PGSERVICE PGSSLMODE PGPASSWORD
p() { psql -X -v ON_ERROR_STOP=1 -At "$@"; }
p <<'SQL'
create role anon; create role authenticated; create role service_role bypassrls;
create table public.market_listings(id uuid primary key,tenant_slug text,seller_id uuid,listing_type text,status text,accepts_offers boolean,locked_buyer_id uuid,locked_at timestamptz,price_cents integer);
create table public.market_listing_sizes(listing_id uuid,size_us numeric,quantity integer);
create table public.market_offers(id uuid primary key,tenant_slug text,listing_id uuid,buyer_id uuid,status text,offer_type text,amount_cents integer,message text,expires_at timestamptz,accepted_order_id uuid,accepted_trade_id uuid);
grant select,update,insert on public.market_listings,public.market_offers to service_role,authenticated;
grant select on public.market_listing_sizes to service_role,authenticated;
insert into market_listings values('00000000-0000-4000-8000-000000000004','fixture','00000000-0000-4000-8000-000000000001','sell','active',true,null,null,10000);
insert into market_offers values('00000000-0000-4000-8000-000000000005','fixture','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002','pending','cash',10000,null,now()+interval '1 hour',null,null);
SQL
p -f "$(dirname "$0")/qa-fixtures/20261231123000_market_manual_postage_draft.sql" >/dev/null
p <<'SQL'
set role service_role;
insert into market_offers(id,tenant_slug,listing_id,buyer_id,status,offer_type,amount_cents,expires_at,postage_policy)
values('00000000-0000-4000-8000-000000000006','fixture','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000003','pending','cash',10000,now()+interval '1 hour','manual-v1');
SQL
reserve="select market_manual_reserve('fixture','00000000-0000-4000-8000-000000000006','00000000-0000-4000-8000-000000000001',700);"
buy="select market_manual_buy_now('fixture','00000000-0000-4000-8000-000000000004','00000000-0000-4000-8000-000000000002');"
# Hold reservation transaction open while competitor and retry use genuinely distinct sessions.
PGAPPNAME=manual_fixture_holder p -c "begin;set role service_role;$reserve select pg_sleep(4);commit;" >"$tmp/holder" & holder=$!
for i in {1..40}; do
  [[ "$(p -c "select count(*) from pg_stat_activity where application_name='manual_fixture_holder' and wait_event='PgSleep'")" == 1 ]] && break
  sleep .1
done
[[ "$(p -c "select count(*) from pg_stat_activity where application_name='manual_fixture_holder' and wait_event='PgSleep'")" == 1 ]]
PGAPPNAME=manual_fixture_retry p -c "set role service_role;$reserve" >"$tmp/retry" & retry=$!
PGAPPNAME=manual_fixture_competitor p -c "set role service_role;$buy" >"$tmp/compete" 2>&1 & competitor=$!
for i in {1..20}; do
 [[ "$(p -c "select count(*) from pg_stat_activity where application_name in ('manual_fixture_retry','manual_fixture_competitor') and wait_event_type='Lock'")" == 2 ]] && break
 sleep .1
done
[[ "$(p -c "select count(*) from pg_stat_activity where application_name in ('manual_fixture_retry','manual_fixture_competitor') and wait_event_type='Lock'")" == 2 ]]
wait "$holder"; wait "$retry"
if wait "$competitor"; then echo 'FAIL: competing buy succeeded' >&2;exit 1;fi
[[ "$(p -c "select count(*) from market_manual_postage_deals")" == 1 ]]
[[ "$(p -c "select status||':'||coalesce(accepted_order_id::text,'none') from market_offers where id='00000000-0000-4000-8000-000000000005'")" == pending:none ]]
[[ "$(p -c "select count(*) from market_offers where accepted_order_id is not null")" == 0 ]]
# Verify atomic expiration and release against actual clock.
p -c "update market_manual_postage_deals set state=jsonb_set(state,'{deadline}','1'::jsonb);" >/dev/null
p -c "set role service_role; select market_manual_advance(tenant_slug,offer_id,buyer_id,1,jsonb_set(jsonb_set(state,'{revision}','2'),'{stage}','\"expired\"'),null) from market_manual_postage_deals;" >/dev/null
[[ "$(p -c 'select count(*) from market_listings where locked_buyer_id is not null') " == 0 ]]
# RLS/API roles never open the private table.
if p -c 'set role authenticated;select address_ciphertext from market_manual_postage_deals;' >/dev/null 2>&1; then exit 1;fi
echo 'PASS: concurrent reservation, same-offer retry, competing Buy Now, observed lock waits, unchanged historical offer, no paid order, atomic expiration and restricted read.'
