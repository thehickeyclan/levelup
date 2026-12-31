#!/usr/bin/env bash
# Run only with an already authorized, fresh disposable Postgres database.
set -euo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?Specify the fresh disposable database guild_counter_test_...}"
[[ "$PGDATABASE" == guild_counter_test_* ]] || { echo 'Refusing non-fixture database'; exit 1; }
command -v psql >/dev/null || { echo 'psql is unavailable'; exit 1; }
p() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
p -f setup.sql
# Grandfathered synthetic fixtures must remain byte-for-byte unchanged.
p <<'SQL'
insert into guild_counter_fixture.listings(id,tenant,seller,quantity,locked_by) values
 ('legacy-order','fixture','seller',0,'legacy-buyer'),('legacy-offer','fixture','seller',1,null),
 ('buy-first','fixture','seller',1,null),('stale','fixture','seller',1,null),('quote-expired','fixture','seller',1,null);
insert into guild_counter_fixture.orders(listing,buyer,amount,postage,tax) values ('legacy-order','legacy-buyer',10000,0,0);
insert into guild_counter_fixture.offers(id,listing,tenant,buyer,proposer,revision,amount,status,expires_at)
 values ('legacy-offer','legacy-offer','fixture','legacy-buyer','seller',0,5000,'open',now()+interval '1 hour');
insert into guild_counter_fixture.offers(id,listing,tenant,buyer,proposer,revision,amount,status,expires_at)
 select id,id,'fixture','buyer','seller',1,10000,'open',now()+interval '1 hour'
 from guild_counter_fixture.listings where id in ('buy-first','stale','quote-expired');
insert into guild_counter_fixture.quotes(id,tenant,offer,buyer,revision,amount,postage,tax,expires_at,verified)
 select id,'fixture',id,buyer,revision,amount,845,0,
 case when id='quote-expired' then now()-interval '1 minute' else now()+interval '1 hour' end,true
 from guild_counter_fixture.offers where id in ('buy-first','stale','quote-expired');
SQL
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
accept() { p -c "select guild_counter_fixture.accept_counter('fixture','$1','buyer',1,'$1');"; }
baseline() { p -c "select row_to_json(o) from guild_counter_fixture.orders o where listing='legacy-order'; select row_to_json(o) from guild_counter_fixture.offers o where id='legacy-offer'; select row_to_json(l) from guild_counter_fixture.listings l where id in ('legacy-order','legacy-offer') order by id;"; }
baseline >"$tmp/before"
# Same counter, two independent connections: both obtain exact same order.
accept retry >"$tmp/r1" & a=$!
accept retry >"$tmp/r2" & b=$!
wait "$a"; wait "$b"; cmp "$tmp/r1" "$tmp/r2"
# Counter and Buy Now compete for one parent row; exactly one succeeds.
accept race >"$tmp/c" 2>"$tmp/c.err" & a=$!
p -c "select guild_counter_fixture.buy_now('race','other-buyer');" >"$tmp/b" 2>"$tmp/b.err" & b=$!
set +e; wait "$a"; ra=$?; wait "$b"; rb=$?; set -e
[[ $(( (ra == 0) + (rb == 0) )) == 1 ]] || { echo 'Reservation race failure'; exit 1; }
# Prove the two independent sessions actually overlap. The first holds its
# row lock after Buy Now; the second is observed waiting for that lock.
PGAPPNAME=fixture_buy_first p -c "begin; select guild_counter_fixture.buy_now('buy-first','other-buyer'); select pg_sleep(3); commit;" >"$tmp/buy-first" & a=$!
for i in {1..30}; do
 if [[ $(p -c "select count(*) from pg_stat_activity where application_name='fixture_buy_first' and wait_event='PgSleep'") == 1 ]]; then break; fi
 sleep 0.1
done
PGAPPNAME=fixture_blocked_counter accept buy-first >"$tmp/blocked" 2>"$tmp/blocked.err" & b=$!
overlap=0
for i in {1..20}; do
 if [[ $(p -c "select count(*) from pg_stat_activity where application_name='fixture_blocked_counter' and wait_event_type='Lock'") == 1 ]]; then overlap=1; break; fi
 sleep 0.1
done
wait "$a"
set +e; wait "$b"; blocked_status=$?; set -e
[[ "$overlap" == 1 && "$blocked_status" != 0 ]] || { echo 'Lock overlap assertion failed'; exit 1; }
echo 'PASS: independent counter session observed waiting on the Buy Now row lock.'
if p -c "select guild_counter_fixture.accept_counter('fixture','stale','buyer',2,'stale');" 2>"$tmp/stale"; then exit 1; fi
if accept quote-expired 2>"$tmp/quote-expired"; then exit 1; fi
baseline >"$tmp/after"
cmp "$tmp/before" "$tmp/after"
echo 'PASS: original synthetic $100 order and $50 pending offer unchanged.'
# Injected mid-transaction failure, invalid quote, expired offer, wrong participant.
if p -c "select guild_counter_fixture.accept_counter('fixture','rollback','buyer',1,'rollback',true);" 2>"$tmp/rollback"; then exit 1; fi
for id in invalid expired; do
 if accept "$id" 2>"$tmp/$id"; then exit 1; fi
done
if p -c "select guild_counter_fixture.accept_counter('fixture','rollback','outsider',1,'rollback');" 2>"$tmp/outsider"; then exit 1; fi
p <<'SQL'
DO $$
BEGIN
 IF (SELECT count(*) FROM guild_counter_fixture.orders WHERE listing='retry')<>1
 OR (SELECT count(*) FROM guild_counter_fixture.outbox WHERE order_id=(SELECT id FROM guild_counter_fixture.orders WHERE listing='retry'))<>1
 OR (SELECT count(*) FROM guild_counter_fixture.orders WHERE listing='race')<>1
 OR EXISTS(SELECT 1 FROM guild_counter_fixture.orders WHERE listing IN ('rollback','invalid','expired','stale','quote-expired'))
 OR EXISTS(SELECT 1 FROM guild_counter_fixture.listings WHERE id IN ('rollback','invalid','expired','stale','quote-expired') AND (locked_by IS NOT NULL OR quantity<>1))
 OR EXISTS(SELECT 1 FROM guild_counter_fixture.quotes WHERE id IN ('rollback','invalid','expired','stale','quote-expired') AND consumed)
 THEN RAISE EXCEPTION 'Atomicity assertions failed'; END IF;
END $$;
SQL
echo 'PASS: real Postgres duplicate accept, competing Buy Now, rollback, invalid quote, expiry, and wrong participant.'
