// Run from repo root with @electric-sql/pglite 0.2.17 on NODE_PATH.
// Disposable, in-memory PostgreSQL only. Never accepts a connection URL.
const { PGlite } = require('@electric-sql/pglite');
const fs = require('node:fs'),
  assert = require('node:assert/strict');
(async () => {
  const db = new PGlite(),
    t = 'public.market_storefront_handles';
  const users = ['001', '002', '003'].map((n) => '00000000-0000-4000-8000-000000000' + n);
  const [a, b, m] = users;
  await db.exec(
    'create role anon;create role authenticated;create schema auth;create table auth.users (id uuid primary key);' +
      users.map((id) => "insert into auth.users values ('" + id + "');").join(''),
  );
  await db.exec(
    fs.readFileSync('supabase/migrations/20261229160000_market_storefront_handles.sql', 'utf8'),
  );
  const request = (id, name, tenant = 'guild') =>
    db
      .query('insert into ' + t + ' (tenant_slug,seller_id,handle) values ($1,$2,$3) returning id', [
        tenant,
        id,
        name,
      ])
      .then((r) => r.rows[0].id);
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
  const first = await request(a, 'mattempo');
  assert.deepEqual(await lookup('mattempo'), []);
  await reject(request(b, 'mat_tempo'), '23505');
  await reject(request(a, 'pivottime'), '23505');
  await reject(db.query('update ' + t + ' set seller_id=$1 where id=$2', [b, first]), 'P0001');
  await reject(db.query('update ' + t + " set tenant_slug='other' where id=$1", [first]), 'P0001');
  await reject(db.query('update ' + t + " set handle='newhandle' where id=$1", [first]), 'P0001');
  await reject(activate(first, a), '23514');
  await activate(first);
  assert.equal((await activate(first)).rows.length, 0);
  await reject(request(b, 'matt3mpo'), '23505');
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
  await reject(request(b, 'mattempo'), '23505');
  await db.query('update ' + t + " set state='blocked' where id=$1", [next]);
  await reject(db.query('update ' + t + " set state='cancelled' where id=$1", [next]), 'P0001');
  await reject(request(b, 'gritline'), '23505');
  assert.deepEqual(await lookup('gritline'), []);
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
  await request(a, 'pivotroom');
  await db.query('delete from auth.users where id=$1', [a]);
  assert.equal((await lookup('mattempo'))[0].seller_id, null);
  await reject(request(b, 'mattempo'), '23505');
  await request(b, 'pivotroom');
  console.log(
    'PASS isolated PostgreSQL: default deny, self-review refusal, claim and slot collisions, tenants, atomic replacement, stale review, reserved history, blocking, account removal',
  );
  await db.close();
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
