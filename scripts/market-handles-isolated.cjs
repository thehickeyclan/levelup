// Run from repo root with @electric-sql/pglite 0.2.17 on NODE_PATH.
// Disposable, in-memory PostgreSQL only. Never accepts a connection URL.
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs'),
  assert = require('node:assert/strict');
(async () => {
  const db = new PGlite(),
    t = 'public.market_storefront_handles';
  const users = ['001', '002', '003', '004', '005'].map((n) => '00000000-0000-4000-8000-000000000' + n);
  const [a, b, m, d, e] = users;
  await db.exec(
    'create role anon;create role authenticated;create schema auth;create table auth.users (id uuid primary key);' +
      users.map((id) => "insert into auth.users values ('" + id + "');").join(''),
  );
  await db.exec(`
    create table public.users(id uuid primary key references auth.users(id) on delete cascade, role text default 'parent', archived_at timestamptz, email text);
    insert into public.users(id) select id from auth.users;
    create table public.market_listings(id uuid primary key default gen_random_uuid(),seller_id uuid,tenant_slug text,status text default 'active',listing_type text default 'sell', locked_buyer_id uuid);
    create table public.market_listing_sizes(listing_id uuid references public.market_listings(id),quantity integer);
    insert into public.market_listings(seller_id,tenant_slug) select id,slug from public.users cross join (values ('guild'),('unrelated')) s(slug);
    create role fixture_backend bypassrls;
    alter default privileges in schema public grant select,insert,update on tables to fixture_backend;
    grant select,update on public.users, public.market_listings, public.market_listing_sizes to fixture_backend; grant insert on public.market_listing_sizes to fixture_backend;
  `);
  await db.query("update public.users set role='admin' where id in ($1,$2)", [a, m]);
  await db.exec(
    fs.readFileSync('supabase/migrations/20261229160000_market_storefront_handles.sql', 'utf8'),
  );
  const attempt = (id, name, tenant = 'guild') =>
    db
      .query(
        'insert into ' +
          t +
          ' (tenant_slug,seller_id,handle) values ($1,$2,$3) returning id,state,handle',
        [tenant, id, name],
      )
      .then((r) => r.rows[0]);
  const request = async (...args) => {
    const row = await attempt(...args);
    assert.equal(row.state, 'pending');
    return row.id;
  };
  const conflict = async (...args) => {
    const row = await attempt(...args);
    assert.equal(row.state, 'conflict');
    assert.equal(row.handle, null);
  };
  const activate = (id, reviewer = m) =>
    db.query(
      'update ' + t + " set state='active',reviewed_by=$2 where id=$1 and state='pending' returning id",
      [id, reviewer],
    );
  const lookup = async (h) =>
    (
      await db.query(
        'select seller_id,state from ' +
          t +
          " where handle=$1 and tenant_slug='guild' and state in ('retired','active')",
        [h],
      )
    ).rows;
  const reject = async (p, code) => assert.rejects(p, (e) => e.code === code);
  assert.equal(
    (
      await db.query(
        "select relrowsecurity from pg_class where oid='public.market_storefront_handles'::regclass",
      )
    ).rows[0].relrowsecurity,
    true,
  );
  await reject(
    db.query(
      'insert into ' + t + " (seller_id,tenant_slug,handle,state) values ($1,'guild','illegal','active')",
      [a],
    ),
    'P0001',
  );
  await db.exec('set role fixture_backend');
  const first = await request(a, 'mattempo');
  assert.deepEqual(await lookup('mattempo'), []);
  await conflict(b, 'mat_tempo');
  await conflict(a, 'pivottime');
  await reject(db.query('update ' + t + ' set seller_id=$1 where id=$2', [b, first]), 'P0001');
  await reject(db.query('update ' + t + " set tenant_slug='other' where id=$1", [first]), 'P0001');
  await reject(db.query('update ' + t + " set handle='newhandle' where id=$1", [first]), 'P0001');
  await reject(activate(first, a), '23514');
  await reject(activate(first, b), 'GM403');
  await activate(first);
  assert.equal((await activate(first)).rows.length, 0);
  await conflict(b, 'matt3mpo');
  await request(b, 'mattempo', 'unrelated');
  const next = await request(a, 'gritline');
  assert.equal((await lookup('mattempo'))[0].state, 'active');
  await db.exec('begin');
  await activate(next);
  await db.exec('rollback');
  assert.equal((await lookup('mattempo'))[0].state, 'active');
  assert.deepEqual(await lookup('gritline'), []);
  await activate(next);
  assert.equal((await lookup('mattempo'))[0].state, 'retired');
  assert.equal((await lookup('gritline'))[0].state, 'active');
  await conflict(b, 'mattempo');
  await db.query('update ' + t + " set state='blocked' where id=$1", [next]);
  await reject(db.query('update ' + t + " set state='cancelled' where id=$1", [next]), 'P0001');
  await conflict(b, 'gritline');
  assert.deepEqual(await lookup('gritline'), []);
  await db.exec('reset role');
  for (const role of ['anon', 'authenticated']) {
    await db.exec('set role ' + role);
    await reject(db.query('select * from ' + t), '42501');
    await reject(request(b, 'newname'), '42501');
    await db.exec('reset role');
  }
  // Verify RLS independently from the revokes, only in this disposable DB.
  await db.exec('begin');
  await db.exec('grant select, insert, update on ' + t + ' to authenticated');
  await db.exec('set local role authenticated');
  assert.deepEqual((await db.query('select * from ' + t)).rows, []);
  assert.deepEqual((await db.query('update ' + t + " set state='cancelled' returning id")).rows, []);
  await reject(request(b, 'newname'), '42501');
  await db.exec('rollback');
  for (const bad of ['Case', '_lead', 'n__x', 'iron12345', 'hello.', 'my number'])
    await reject(request(b, bad), '23514');
  const tmp = await request(a, 'pivotroom');
  await db.query('update public.users set archived_at=now() where id=$1', [a]);
  await reject(activate(tmp), 'GM403');
  await db.query('update public.users set archived_at=null where id=$1', [a]);
  await db.query('delete from auth.users where id=$1', [a]);
  assert.equal((await lookup('mattempo'))[0].seller_id, null);
  await conflict(b, 'mattempo');
  await request(b, 'pivotroom');
  await db.exec('set role fixture_backend');
  const live = await request(d, 'ironroute');
  await activate(live);
  const waiting = await request(d, 'pivotline');
  await db.query(
    "update public.market_listings set status='sold' where seller_id=$1 and tenant_slug='guild'",
    [d],
  );
  await reject(activate(waiting), 'GM403');
  await db.query("update public.market_listings set status='active' where seller_id=$1", [d]);
  await db.query(
    'insert into public.market_listing_sizes select id,0 from public.market_listings where seller_id=$1',
    [d],
  );
  await reject(activate(waiting), 'GM403');
  assert.equal((await lookup('ironroute'))[0].state, 'active');
  await db.query(
    "update public.users set archived_at=now(),email='deleted-'||id::text||'@anonymized.invalid' where id=$1",
    [d],
  );
  assert.equal((await lookup('ironroute'))[0].seller_id, null);
  assert.equal(
    (await db.query('select state from ' + t + ' where id=$1', [waiting])).rows[0].state,
    'cancelled',
  );
  await db.query('update public.users set archived_at=null where id=$1', [d]);
  assert.equal((await lookup('ironroute'))[0].seller_id, null);
  for (let n = 0; n < 10; n++) await conflict(e, 'ir0nroute');
  await reject(request(e, 'neutralname'), 'GM429');
  for (let n = 0; n < 3; n++) {
    const id = await request(e, 'pivotroom', 'unrelated');
    await db.query('update ' + t + " set state='cancelled' where id=$1", [id]);
  }
  await reject(request(e, 'pivotroom', 'unrelated'), 'GM429');
  await db.exec('reset role');
  console.log(
    'PASS simulated backend, admin recheck, soft-delete and anonymous reservations, inventory withdrawal, size exhaustion, ten attempts, three requests per tenant',
  );
  console.log(
    'PASS isolated PostgreSQL: default deny, self-review refusal, claim and slot collisions, tenants, atomic replacement, stale review, reserved history, blocking, account removal',
  );
  await db.close();
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
