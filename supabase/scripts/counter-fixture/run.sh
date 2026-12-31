#!/usr/bin/env bash
# Run only with an already authorized, fresh disposable Postgres database.
set -euo pipefail
cd "$(dirname "$0")"
: "${PGDATABASE:?Specify the fresh disposable database guild_counter_test_...}"
[[ "$PGDATABASE" == guild_counter_test_* ]] || { echo 'Refusing non-fixture database'; exit 1; }
command -v psql >/dev/null || { echo 'psql is unavailable'; exit 1; }
p() { psql -X -qAt -v ON_ERROR_STOP=1 "$@"; }
p -f setup.sql
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
accept() { p -c "select guild_counter_fixture.accept_counter('fixture','$1','buyer',1,'$1');"; }
# Same counter, two independent connections: both obtain exact same order.
accept retry >"$tmp/r1" & a=$!
accept retry >"$tmp/r2" & b=$!
wait "$a"; wait "$b"; cmp "$tmp/r1" "$tmp/r2"
# Counter and Buy Now compete for one parent row; exactly one succeeds.
accept race >"$tmp/c" 2>"$tmp/c.err" & a=$!
p -c "select guild_counter_fixture.buy_now('race','other-buyer');" >"$tmp/b" 2>"$tmp/b.err" & b=$!
set +e; wait "$a"; ra=$?; wait "$b"; rb=$?; set -e
[[ $(( (ra == 0) + (rb == 0) )) == 1 ]] || { echo 'Reservation race failure'; exit 1; }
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
 OR EXISTS(SELECT 1 FROM guild_counter_fixture.orders WHERE listing IN ('rollback','invalid','expired'))
 OR EXISTS(SELECT 1 FROM guild_counter_fixture.listings WHERE id IN ('rollback','invalid','expired') AND (locked_by IS NOT NULL OR quantity<>1))
 OR EXISTS(SELECT 1 FROM guild_counter_fixture.quotes WHERE id IN ('rollback','invalid','expired') AND consumed)
 THEN RAISE EXCEPTION 'Atomicity assertions failed'; END IF;
END $$;
SQL
echo 'PASS: real Postgres duplicate accept, competing Buy Now, rollback, invalid quote, expiry, and wrong participant.'
