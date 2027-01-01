#!/usr/bin/env bash
# No database URL or host mounts. Only an ephemeral, network-isolated PostgreSQL.
set -euo pipefail
ctx=${DOCKER_CONTEXT:-default}
d() { docker --context "$ctx" "$@"; }
db=$(d run --rm --network none --tmpfs /var/lib/postgresql/data --pull=never -d -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine)
scratch=$(mktemp -d)
trap 'd rm -fv "$db" >/dev/null; rm -f "$scratch"/{1,2}; rmdir "$scratch"' EXIT
q() { d exec -i "$db" psql -U postgres -v ON_ERROR_STOP=1 -qAtX "$@"; }
for i in {1..30}; do if q -c 'select 1' >/dev/null 2>&1; then break; fi; sleep 1; done
q <<'SQL'
create role anon;create role authenticated;create role service_role bypassrls;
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
apply rollback
test "$(q -c "select count(*) from pg_class where relname ~ '^market_manual_'")" = 0
apply commit
test "$(q -c 'select count(*) from market_offers where amount_cents=8500 and postage_policy is null and not manual_buy_now')" = 1
seller=00000000-0000-4000-8000-000000000001
order=00000000-0000-4000-8000-000000000004
q <<SQL >/dev/null
set role service_role;
select market_manual_buy_now('guild','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002');
insert into market_manual_payment_orders(id,offer_id,tenant_slug,buyer_id,seller_id,item_cents,postage_cents,tax_cents,fee_cents,total_cents,seller_proceeds_cents,tax_calculation_id,confirmed_revision,expires_at,status,session_id,payment_id,tax_transaction_id,tracking_number)
select '$order',offer_id,'guild',buyer_id,seller_id,10000,845,786,700,11631,10145,'taxcalc_fixture',1,now()+interval '1 hour','shipped','cs_test_fixture','pi_fixture','tax_fixture','TEST1234' from market_manual_postage_deals;
SQL
step() { q -c "set role ${role:-service_role}; select market_manual_settlement_step('$order','$seller','${recipient:-acct_Test}','ch_Test','pi_fixture',367,'$1',$2${3:-})"; }
deny() { if "$@" >/dev/null 2>&1; then echo "unexpected success: $*" >&2; exit 1; fi; }
deny step transfer 10145
q -c "update market_manual_payment_orders set status='completed'; update market_manual_postage_deals set state=state||jsonb_build_object('stage','completed','receiptSource','buyer-confirmed')"
for role in authenticated anon; do
 deny step transfer 10145
 deny q -c "set role $role; select * from market_manual_settlements"
done
unset role
deny q -c "set role service_role; delete from market_manual_settlement_events"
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
 token=$(step "$op" "$cents")
 test "${#token}" = 36
 test -z "$(step "$op" "$cents")"
 step "$op" "$cents" ",'$token','$ref'" >/dev/null
done
test "$(q -c 'select count(*) from market_manual_settlement_events')" = 8
echo 'PASS rollback, legacy preservation, access denial, receipt gate, two-session single claim, binding, amount, sequencing, replay and eight immutable events'
