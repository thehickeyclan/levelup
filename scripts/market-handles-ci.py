"""PR 51 only. No connection parameters, published ports, host mounts or external accounts."""
import base64
import hmac
import json
import os
from pathlib import Path
import secrets
import subprocess as sp
import time
import urllib.error
import urllib.request
from contextlib import ExitStack

if not __debug__ or os.getenv("GITHUB_ACTIONS") != "true" or os.getenv("GITHUB_REF") != "refs/pull/51/merge":
    raise SystemExit("Requires the isolated PR 51 runner with assertions enabled")

suffix = secrets.token_hex(8)
network = "handles-" + suffix
db, api = "pg-" + suffix, "rest-" + suffix
pw, key = secrets.token_hex(32), secrets.token_hex(32)
table = "public.market_storefront_handles"
migration = Path("supabase/migrations/20261229160000_market_storefront_handles.sql")
psql = ["docker", "exec", "-i", db, "psql", "-XqAt", "-v", "ON_ERROR_STOP=1",
        "-v", "VERBOSITY=verbose", "-U", "postgres", "-d", "postgres"]
service = "set role service_role; set statement_timeout='12s';"


def sql(query, prefix=service, error=None):
    p = sp.run(psql, input=prefix + query, text=True, capture_output=True, timeout=18)
    if error:
        assert p.returncode and error in p.stderr, (error, p.stderr)
    elif p.returncode:
        raise RuntimeError(p.stderr)
    return p.stdout.strip()


def wait_until(check, seconds=8):
    end = time.monotonic() + seconds
    while not check():
        if time.monotonic() > end:
            raise TimeoutError(check.__name__)
        time.sleep(.1)


def start(stack, name, image, env, *args):
    cmd = ["docker", "run", "--detach", "--network", network, "--name", name]
    for var in env:
        cmd.extend(["-e", var])
    sp.run(cmd + [image, *args], check=True, env={**os.environ, **env})
    stack.callback(sp.run, ["docker", "rm", "-fv", name])


def uid(i):
    return f"00000000-0000-4000-8000-{i:012d}"


def claim(i, name, tenant="guild"):
    return (f"insert into {table}(seller_id,tenant_slug,handle) values "
            f"('{uid(i)}','{tenant}','{name}') returning state;")


def approve(name, reviewer=9):
    return (f"update {table} set state='active', reviewed_by='{uid(reviewer)}' "
            f"where tenant_slug='guild' and state='pending' and handle='{name}' returning state;")


def detach(i):
    return (f"update public.users set archived_at=now(),email='deleted-{uid(i)}@anonymized.invalid' "
            f"where id='{uid(i)}';")


def race(first, second, expected, *, wait=True, commit=True):
    # Hold the first transaction open until the other backend is visibly blocked
    # or has returned NOWAIT. A sequential run cannot pass either test.
    with sp.Popen(psql, stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE, text=True) as a:
        a.stdin.write(service + "begin; " + first + "\n\\echo locked\n")
        a.stdin.flush()
        if not a.stdout.readline().strip() == expected[0] or a.stdout.readline().strip() != "locked":
            a.kill()
            raise AssertionError(a.stderr.read())
        with sp.Popen(psql, stdin=sp.PIPE, stdout=sp.PIPE, stderr=sp.PIPE, text=True) as b:
            b.stdin.write(service + "set application_name='second51';" + second)
            b.stdin.close()
            try:
                if wait:
                    wait_until(lambda: sql("select count(*) from pg_stat_activity where "
                                           "application_name='second51' and cardinality(pg_blocking_pids(pid))>0;",
                                           prefix="") == "1")
                else:
                    assert b.wait(timeout=5) != 0 and "55P03" in b.stderr.read()
            finally:
                a.stdin.write("commit;" if commit else "rollback;")
                a.stdin.close()
                assert a.wait(timeout=5) == 0, a.stderr.read()
            if wait:
                assert b.wait(timeout=14) == 0, b.stderr.read()
                result = b.stdout.read().strip()
                assert result == expected[1], (result, expected)


def token(role):
    def encode(data):
        return base64.urlsafe_b64encode(data).rstrip(b"=")
    data = encode(b'{"alg":"HS256","typ":"JWT"}') + b"." + encode(
        json.dumps({"role": role, "exp": int(time.time()) + 300}).encode())
    return (data + b"." + encode(hmac.digest(key.encode(), data, "sha256"))).decode()


def lookup(host, handle, role="service_role"):
    url = (f"http://{host}:3000/market_storefront_handles?select=seller_id,owner:users!inner(id)"
           f"&owner.archived_at=is.null&tenant_slug=eq.guild&state=in.(active,retired)&handle=eq.{handle}")
    req = urllib.request.Request(url, headers={"Authorization": "Bearer " + token(role)})
    direct = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with direct.open(req, timeout=3) as res:
            assert role == "service_role"
            return [r["seller_id"] for r in json.load(res)]
    except urllib.error.HTTPError as exc:
        if exc.code == 503:
            raise  # Schema cache isn't ready. Only the startup probe retries.
        assert role != "service_role" and exc.code in (401, 403), (exc.code, exc.read())


def run(stack):
    start(stack, db, "supabase/postgres:17.6.1.136@sha256:f371b5f3f2ac0a05703f33d6e6134515fb2498cab708fb948a0aeb7481467c00",
          {"POSTGRES_PASSWORD": pw, "PGPASSWORD": pw, "POSTGRES_DB": "postgres", "PGPORT": "5432",
           "POSTGRES_HOST": "/var/run/postgresql", "POSTGRES_PORT": "5432", "JWT_EXP": "3600"},
          "postgres", "-c", "config_file=/etc/postgresql/postgresql.conf")
    wait_until(lambda: sp.run(["docker", "exec", db, "pg_isready", "-q", "-h", "127.0.0.1",
                               "-U", "postgres"]).returncode == 0, 75)
    print(sql("select version(); show transaction_isolation;", prefix=""))
    # The image supplies auth.users, database roles and their defaults. No grants here.
    # Only the fixture's authenticator password is set, as in local Supabase Compose.
    sp.run(psql + ["-U", "supabase_admin"], input=f"alter role authenticator password '{pw}';",
           text=True, check=True, capture_output=True)
    sql("""
        create table public.users(id uuid primary key references auth.users(id) on delete cascade,
          role text default 'parent', archived_at timestamptz, email text);
        create table public.market_listings(id uuid primary key default gen_random_uuid(),seller_id uuid,
          tenant_slug text,status text default 'active',listing_type text default 'sell',locked_buyer_id uuid);
        create table public.market_listing_sizes(listing_id uuid references public.market_listings(id),quantity int);
        insert into auth.users(id) select ('00000000-0000-4000-8000-' || lpad(i::text,12,'0'))::uuid
          from generate_series(1,9) i;
        insert into public.users(id) select id from auth.users;
        insert into public.market_listings(seller_id,tenant_slug)
          select id,slug from public.users cross join (values ('guild'),('other')) v(slug);
        insert into public.market_listing_sizes select id,1 from public.market_listings;
        update public.users set role='admin' where id='""" + uid(9) + "';", prefix="")
    sql(migration.read_text(), prefix="")
    assert sql("select current_user;") == "service_role"
    assert sql(f"select relrowsecurity from pg_class where oid='{table}'::regclass;") == "t"
    for relation, privileges in {
        table: ("SELECT", "INSERT", "UPDATE"),
        "public.users": ("SELECT", "UPDATE"),
        "public.market_listings": ("SELECT", "UPDATE"),
        "public.market_listing_sizes": ("SELECT", "UPDATE"),
    }.items():
        for privilege in privileges:
            assert sql(f"select has_table_privilege(current_user,'{relation}','{privilege}');") == "t", (
                relation, privilege)
    print("PASS service_role effective table privileges for handle writes and inventory/user locks")
    for role in ("anon", "authenticated"):
        for stmt in (f"select * from {table};", claim(1, "denied"), f"update {table} set handle='nope';",
                     f"delete from {table};"):
            sql(stmt, prefix=f"set role {role};", error="42501")
    print("PASS RLS enabled and client SELECT/INSERT/UPDATE/DELETE denied")
    race(claim(1, "matclub"), claim(2, "matc1ub"), ("pending", "conflict"))
    assert sql(claim(2, "matclub", "other")) == "pending"
    assert sql(approve("matclub")) == "active"
    race(claim(1, "matforce"), claim(1, "matmove"), ("pending", None), wait=False)
    sql(approve("matforce", 2), error="GM403")
    race(approve("matforce"), approve("matforce"), ("active", ""))
    assert sql(f"select handle,state from {table} where seller_id='{uid(1)}' order by handle;") == (
        "matclub|retired\nmatforce|active")
    assert sql(claim(2, "matclub")) == "conflict"
    race(claim(3, "fastfeet"), claim(4, "fastfeet"), ("pending", "pending"), commit=False)
    race(f"update {table} set state='cancelled' where handle='fastfeet' returning state;",
         approve("fastfeet"), ("cancelled", ""))
    print("PASS overlapping folded claims, tenant separation, same-owner contention, competing approvals,"
          " rename, retired-name protection, rollback and cancellation")
    start(stack, api, "postgrest/postgrest:v14.18@sha256:c7cd7e265a85b05248abf53f4473fcec7e327c282d0bd0cf60f1551996d09fcf",
          {"PGRST_DB_URI": f"postgres://authenticator:{pw}@{db}:5432/postgres",
           "PGRST_DB_SCHEMAS": "public", "PGRST_JWT_SECRET": key, "PGRST_DB_ANON_ROLE": "anon"})
    host = sp.check_output(["docker", "inspect", "-f",
                            "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}", api], text=True).strip()

    def ready():
        try:
            return lookup(host, "matforce") == [uid(1)]
        except urllib.error.URLError:
            return False

    try:
        wait_until(ready, 25)
    except TimeoutError:
        logs = sp.run(["docker", "logs", "--tail", "6", api], capture_output=True, text=True)
        print((logs.stdout + logs.stderr).replace(pw, "REDACTED").replace(key, "REDACTED"))
        raise
    assert lookup(host, "matclub") == [uid(1)]
    for role in ("anon", "authenticated"):
        lookup(host, "matforce", role)
    sql(f"update public.users set archived_at=now() where id='{uid(1)}';")
    assert lookup(host, "matclub") == lookup(host, "matforce") == []
    sql(f"update public.users set archived_at=null where id='{uid(1)}';")
    assert lookup(host, "matforce") == [uid(1)]
    print("PASS service_role writes, PostgREST owner joins, client denial and archive/restore")
    assert sql(claim(1, "matline")) == "pending"
    race(approve("matline"), detach(1), ("active", ""))
    assert lookup(host, "matline") == lookup(host, "matforce") == lookup(host, "matclub") == []
    assert sql(claim(2, "matline")) == "conflict"
    assert sql(claim(5, "footwork")) == "pending"
    race(f"select id from public.users where id='{uid(5)}' for update;" + detach(5),
         claim(5, "matteam"), (uid(5), None), wait=False)
    assert sql(f"select state,seller_id is null from {table} where handle='footwork';") == "cancelled|t"
    assert sql(claim(6, "matroom")) == "pending"
    assert sql(approve("matroom")) == "active"
    assert sql(claim(6, "matspace")) == "pending"
    sql(f"delete from public.users where id='{uid(6)}';")
    sql(f"delete from auth.users where id='{uid(6)}';", prefix="")
    assert sql(f"select state,seller_id is null from {table} where handle='matspace';") == "cancelled|t"
    assert lookup(host, "matroom") == []
    assert sql(claim(2, "matroom")) == "conflict"
    assert sql(f"select count(*) from {table} where seller_id in ('{uid(1)}','{uid(5)}','{uid(6)}');") == "0"
    assert sql(claim(8, "matchtime")) == "pending"
    race(f"select id from public.users where id='{uid(8)}' for update;",
         approve("matchtime"), (uid(8), None), wait=False)
    sql(detach(8))
    assert sql(approve("matchtime")) == ""
    print("PASS anonymization, concurrent deletion, detached history, pending cancellation and purge")
    # A hardened project may lack default privileges. Confirm that this is a real stop condition.
    sql(f"begin; revoke all on {table} from service_role;" + service + detach(7), prefix="", error="42501")
    assert sql(f"select archived_at is null from public.users where id='{uid(7)}';") == "t"
    print("PASS missing service grant blocks anonymization and rolls back. Verify target grants before migration.")
    # Exercise a restricted ACL only inside a rolled-back fixture. No migration grant.
    restricted = (f"begin; revoke all on {table} from service_role; "
                  f"grant select,insert,update on {table} to service_role; " + service)
    result = sql(restricted + claim(7, "goldmat") + approve("goldmat") + detach(7)
                 + f"select seller_id is null,has_table_privilege(current_user,'{table}','DELETE') "
                   f"from {table} where handle='goldmat'; rollback;", prefix="")
    assert result == "pending\nactive\nt|f", result
    assert sql(f"select count(*) from {table} where handle='goldmat';") == "0"
    assert sql(f"select archived_at is null from public.users where id='{uid(7)}';") == "t"
    print("PASS fixture-only SELECT/INSERT/UPDATE permits claim, approval and anonymization without DELETE")


with ExitStack() as cleanup:
    sp.run(["docker", "network", "create", "--internal", network], check=True)
    cleanup.callback(sp.run, ["docker", "network", "rm", network])
    run(cleanup)
