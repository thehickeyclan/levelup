#!/usr/bin/env bash
# No database URL or host mounts. Only an ephemeral, network-isolated PostgreSQL.
set -euo pipefail
ctx=${DOCKER_CONTEXT:-default}
d() { docker --context "$ctx" "$@"; }
db=$(d run --rm --network none --tmpfs /var/lib/postgresql/data --pull=never -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17.6-alpine)
scratch=$(mktemp -d)
trap 'd rm -fv "$db" >/dev/null; rm -f "$scratch"/{1,2}; rmdir "$scratch"' EXIT
q() { d exec -i "$db" psql -U postgres -v ON_ERROR_STOP=1 -qAtX "$@"; }
for i in {1..30}; do if q -c 'select 1' >/dev/null 2>&1; then break; fi; sleep 1; done
q <<'SQL'
create role anon;create role authenticated;create role service_role bypassrls;
-- Model broad Supabase defaults before migrations re-grant just the required operations.
alter default privileges in schema public grant all on tables to service_role,authenticated,anon;
alter default privileges in schema public grant execute on functions to service_role,authenticated,anon;
create schema auth;
create table auth.users(id uuid primary key);
insert into auth.users values ('00000000-0000-4000-8000-000000000005'),('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
SQL
for t in market_listings market_orders market_trades market_offers market_listing_sizes; do
 sed -n "/^CREATE TABLE IF NOT EXISTS public.$t (/,/^);/p" supabase/migrations/2026070*guild_market_foundation.sql supabase/migrations/20260722000000_market_listing_sizes.sql |q
done
q <<'SQL'
alter table market_listings add column accepts_offers boolean not null default false;
grant select,update,insert on all tables in schema public to service_role;
insert into market_listings(id,tenant_slug,seller_id,listing_type,status,price_cents,accepts_offers)
 values ('00000000-0000-4000-8000-000000000003','guild','00000000-0000-4000-8000-000000000001','sell','active',10000,true);
insert into market_offers(tenant_slug,listing_id,buyer_id,status,offer_type,amount_cents,expires_at)
 values('guild','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000005','pending','cash',8500,now()+interval '1 day');
SQL
apply() {
 { echo "begin; set local lock_timeout='2s';"
 cat supabase/migrations/20261231123000_market_manual_postage_draft.sql supabase/migrations/20261231123100_market_manual_payment_draft.sql supabase/migrations/20270101163000_market_manual_settlement_journal.sql
 echo "$1;"
 }|q
}
q -c 'show server_version'
test -z "$(q -f - <supabase/scripts/manual-catalog-preflight.sql)"
apply rollback
test "$(q -c "select count(*) from information_schema.columns where table_name='market_offers' and column_name in ('postage_policy','manual_buy_now')")" = 0
test "$(q -c "select count(*) from pg_proc where proname like 'market_manual_%'")" = 0
test "$(q -c "select count(*) from pg_trigger where tgname like 'market_manual_%'")" = 0
echo 'PASS rollback columns, routines, guards'
test "$(q -c "select count(*) from pg_class where relname ~ '^market_manual_'")" = 0
apply commit
snapshot(){ q -c "select md5(row_to_json(f)::text) from market_offers f order by id;select md5(row_to_json(e)::text) from market_manual_settlement_events e order by request_id,phase;select md5(row_to_json(j)::text) from market_manual_settlements j order by order_id;select md5(row_to_json(p)::text) from market_manual_payment_orders p order by id"; }
q -c "grant select,update on market_offers to authenticated"
q -c "begin; set role authenticated; update market_offers set status='declined' where postage_policy is null; rollback"
q -c "begin; set role service_role; update market_offers set status='declined' where postage_policy is null; rollback"
test "$(q -c "select count(*) from pg_class where relname like 'market_manual_%' and relkind='r' and relrowsecurity")" = 5
echo 'PASS all five RLS tables'
test "$(q -c 'select count(*) from market_offers where amount_cents=8500 and postage_policy is null and not manual_buy_now')" = 1
seller=00000000-0000-4000-8000-000000000001
order=00000000-0000-4000-8000-000000000004
q <<SQL >/dev/null
set role service_role;
select market_manual_buy_now('guild','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002');
SQL
expect_error(){ local expected=$1; if q >"$scratch/1" 2>&1; then echo "FAIL expected $expected"; exit 1; fi; grep -F "ERROR:  $expected" "$scratch/1" >/dev/null || { cat "$scratch/1"; exit 1; }; echo "PASS denied $expected"; }
expect_error 'review final total' <<'SQL'
begin;
set role service_role;
update market_manual_postage_deals set address_ciphertext='fixture',state=state||'{"stage":"payment","destination":{"addressRef":"fixture"},"tax":{"calculationId":"taxcalc_fixture","addressRef":"fixture","itemCents":10000,"postageCents":845,"cents":786},"rate":{"cents":845},"totalCents":11631}'::jsonb;
select 'missing tax and postage expiry -> '||(market_manual_prepare_payment(tenant_slug,offer_id,buyer_id,1,11631)->>'stage') from market_manual_postage_deals;
rollback;
SQL
# Exercise the full RPC route, including retries, before testing the journal.
q <<'SQL'
begin;
set role service_role;
do $$
declare
 d market_manual_postage_deals; s jsonb; expiry bigint; oid uuid;
begin
 select * into strict d from market_manual_postage_deals;
 expiry:=(d.state->>'deadline')::bigint;
 s:=market_manual_advance('guild',d.offer_id,d.buyer_id,1,d.state||'{"stage":"quote","revision":2,"destination":{"addressRef":"fixture"}}','fixture');
 s:=market_manual_advance('guild',d.offer_id,d.seller_id,2,s||jsonb_build_object('stage','tax','revision',3,'rate',jsonb_build_object('carrier','fixture','cents',845,'expiresAt',expiry)));
 s:=market_manual_advance('guild',d.offer_id,d.buyer_id,3,s||jsonb_build_object('stage','payment','revision',4,'totalCents',11631,'tax',jsonb_build_object('addressRef','fixture','itemCents',10000,'postageCents',845,'cents',786,'calculationId','taxcalc_fixture','expiresAt',expiry)));
 s:=market_manual_prepare_payment('guild',d.offer_id,d.buyer_id,4,11631);
 oid:=(s->>'orderId')::uuid;
 assert s=market_manual_prepare_payment('guild',d.offer_id,d.buyer_id,4,11631);
 perform market_manual_attach_session('guild',d.offer_id,oid,'cs_test_fixture');
 s:=market_manual_provider_event('guild',d.offer_id,oid,'evt_paid','paid','cs_test_fixture','pi_fixture',11631,'tax_fixture');
 assert s=market_manual_provider_event('guild',d.offer_id,oid,'evt_paid','paid','cs_test_fixture','pi_fixture',11631,'tax_fixture');
 perform market_manual_fulfill('guild',d.offer_id,d.seller_id,(s->>'revision')::integer,'ship','TEST1234');
 assert (select count(*) from market_manual_payment_events)=1;
end $$;
commit;
SQL
order=$(q -c "select id from market_manual_payment_orders")
echo 'PASS synthetic reservation to service-role RPC shipment and payment replay'
step() { q -c "set role ${role:-service_role}; select market_manual_settlement_step('$order','$seller','${recipient:-acct_Test}','ch_Test','pi_fixture',367,'$1',$2${3:-})"; }
deny() { if "$@" >/dev/null 2>&1; then echo "unexpected success: $*" >&2; exit 1; fi; }
expect_error 'unavailable' <<'SQL'
begin;
set role service_role;
select 'NULL actor and revision allowed: '||(market_manual_advance(tenant_slug,offer_id,null,null,state||'{"stage":"quote","revision":2}'::jsonb)->>'stage') from market_manual_postage_deals;
rollback;
SQL
expect_error 'unavailable' <<'SQL'
begin;
update market_manual_payment_orders set session_id=null;
update market_manual_payment_orders set status='pending_payment';
set role service_role;
select 'Session pattern accepted malformed prefix: '||(market_manual_attach_session('guild',offer_id,id,'csXtestYbad')->>'sessionId') from market_manual_payment_orders;
rollback;
SQL
deny step transfer 10145
q -c "set role service_role; select market_manual_fulfill('guild',offer_id,buyer_id,(state->>'revision')::integer,'receipt') from market_manual_postage_deals" >/dev/null
test "$(q -c "select count(*) from market_listings where status='sold' and locked_buyer_id is null")" = 1
for role in authenticated anon; do
deny step transfer 10145
 deny q -c "set role $role; select * from market_manual_settlements"
done
unset role
for table in market_manual_postage_deals market_manual_payment_orders market_manual_payment_events market_manual_settlements market_manual_settlement_events; do
 deny q -c "set role service_role; delete from $table where false"
 for role in anon authenticated; do
   deny q -c "set role $role; select * from $table limit 0"
 done
 unset role
done
deny q -c "set role service_role; update market_manual_payment_events set kind='changed' where false"
echo 'PASS explicit least privilege under broad default grants'
deny step transfer 10144
step transfer 10145 > "$scratch/1" & one=$!
step transfer 10145 > "$scratch/2" & two=$!
wait "$one";wait "$two"
token=$(cat "$scratch/1" "$scratch/2"|grep -E '^[0-9a-f-]{36}$')
test "${#token}" = 36
deny step reversal 10145
recipient=acct_Other deny step transfer 10145 ",'$token','tr_Test'"
step transfer 10145 ",'$token','tr_Test'" >/dev/null
step transfer 10145 ",'$token','tr_Test'" >/dev/null
deny step transfer 10145 ",'$token','tr_Other'"
deny step reversal 100
deny step refund 11631
for args in 'reversal 10145 trr_Test' 'refund 11631 re_Test' 'tax_reversal 786 tax_reversal_Test'; do
 read -r op cents ref <<< "$args"
 if [ "$op" = tax_reversal ]; then
   q <<'SQL'
begin;
set role service_role;
do $$
declare
 o market_manual_payment_orders;
 result uuid;
begin
 select * into strict o from market_manual_payment_orders;
 perform market_manual_provider_event('guild',o.offer_id,o.id,'evt_fixture','refunded',o.session_id,o.payment_id,o.total_cents,'tax_reversal_Test');
 for i in 1..2 loop
   result:=market_manual_settlement_step(o.id,o.seller_id,'acct_Test','ch_Test',o.payment_id,367,'tax_reversal',786);
   assert result is null;
 end loop;
 assert (select count(*) from market_manual_settlement_events)=8;
 assert (select count(*) from market_manual_settlement_events where operation='tax_reversal' and phase='confirmed' and provider_ref='tax_reversal_Test')=1;
end $$;
rollback;
SQL
   echo 'PASS webhook-first exact tax reversal recorded once without new provider request'
 fi
 token=$(step "$op" "$cents")
 test "${#token}" = 36
 test -z "$(step "$op" "$cents")"
 step "$op" "$cents" ",'$token','$ref'" >/dev/null
done
test "$(q -c 'select count(*) from market_manual_settlement_events')" = 8
echo 'PASS rollback, legacy preservation, access denial, receipt gate, two-session single claim, binding, amount, sequencing, replay and eight immutable events'

before=$(snapshot)
if apply commit 2>"$scratch/1"; then echo 'unexpected reapplication'; exit 1; fi
grep 'ERROR:.*manual_buy_now.*already exists' "$scratch/1"
test "$(snapshot)" = "$before"
echo 'PASS duplicate application aborted atomically, offer/order/settlement history identical'
