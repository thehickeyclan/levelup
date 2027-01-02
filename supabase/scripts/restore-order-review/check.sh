#!/bin/bash
set -euo pipefail
db=$(docker run --rm -d --pull never --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust postgres:17.6-alpine)
trap 'docker stop "$db" >/dev/null' EXIT
q(){ docker exec -i "$db" psql -X -v ON_ERROR_STOP=1 -qAt -U postgres "$@"; }
for n in {1..30};do q -c 'select 1' >/dev/null 2>&1 && break;sleep 1;done
q <<'SQL'
create role anon; create role authenticated; create role service_role;
create table market_listings(id int primary key, tenant_slug text default 'guild', status text, created_at timestamptz default now(), price_cents int);
create view market_stock with(security_invoker=true) as select id,tenant_slug,created_at from market_listings where status='active';
grant select on market_stock,market_listings to service_role;
insert into market_listings(id,status,created_at) select n,'active',now()-n*interval '1 day' from generate_series(1,160) n;
update market_listings set status='archived' where id=160;
SQL
q -1 < "$(dirname "$0")/20270102113000_guild_market_publish_order.sql"
q <<'SQL'
do $$
declare stamp timestamptz; original timestamptz;
begin
 assert not exists(select from market_listings where last_published_at is not null);
 assert not has_table_privilege('anon','guild_market_stock','select');
 assert not has_table_privilege('authenticated','guild_market_stock','select');
 select created_at into original from market_listings where id=160;
 insert into market_listings(id,status) values(161,'active');
 update market_listings set status='active' where id=160 returning last_published_at into stamp;
 update market_listings set created_at=now(),last_published_at=now()+interval '1 year',price_cents=5000 where id=160;
 assert (select created_at=original and last_published_at=stamp from market_listings where id=160);
 update market_listings set status='active',last_published_at=now() where id=1;
 assert (select last_published_at is null from market_listings where id=1);
 set local role service_role;
 assert (select array_agg(id) from (select id from guild_market_stock order by last_published_at desc nulls last,created_at desc,id limit 3) x)=array[160,161,1];
 assert (select array_agg(id) from (select id from guild_market_stock order by last_published_at desc nulls last,created_at desc,id offset 59 limit 2) x)=array[58,59];
 reset role;
 insert into market_listings(id,status) values(162,'draft');
 update market_listings set status='active' where id=162;
 update market_listings set status='pending_sale' where id=160;
 update market_listings set status='active' where id=160;
 assert (select last_published_at=stamp from market_listings where id=160);
 assert (select id from guild_market_stock order by last_published_at desc nulls last,created_at desc,id limit 1)=162;
end $$;
SQL
echo 'PASS publish/restore, old rows, edit, immutable creation, role access, reservation release, first page'
