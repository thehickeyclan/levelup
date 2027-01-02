// Standalone disposable verification. Requires an existing local PGlite package.
// Example: PGLITE_MODULE=/absolute/path/to/@electric-sql/pglite/dist/index.js node verify-ledger.mjs
// No network, credentials, Supabase or payment provider access.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
const local = process.env.PGLITE_MODULE;
if (!local || !local.startsWith('/')) throw Error('Supply existing absolute local PGLITE_MODULE path');
const { PGlite } = await import(pathToFileURL(local).href);
const db = new PGlite();
const sql = await readFile(new URL('./isolated-ledger.sql', import.meta.url), 'utf8');
const version = 'guild-sale-5pct-proposal-v1';
async function order(id, recipient, options = {}) {
  const { verified = true, policy = version, kind = 'sale', amount = 15000, shipping = 1000,
    fee = Math.floor((amount * 500 + 5000) / 10000), status = 'paid',
    paid = true, delivered = true, disputed = false, refunded = 0 } = options;
  await db.query('INSERT INTO draft_sale_orders VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
    [id,recipient,verified,policy,kind,amount,shipping,fee,status,paid,delivered,disputed,refunded]);
}
async function claim(id) {
  const r = await db.query('SELECT draft_complete($1) AS credit', [id]);
  return Number(r.rows[0].credit);
}
try {
  await db.exec(sql);
  await Promise.all(Array.from({length: 32}, (_, i) => order('parallel-'+i,'one-recipient')));
  const concurrent = await Promise.all(Array.from({length: 32}, (_, i) => claim('parallel-'+i)));
  assert.equal(concurrent.filter(x=>x===750).length,1);
  assert.equal(concurrent.filter(x=>x===0).length,31);
  assert.equal(Number((await db.query("SELECT count(*) AS n FROM draft_sale_orders WHERE status='completed'")).rows[0].n),32);
  const sameOrder = await db.query("SELECT order_id FROM draft_first_sale_credits WHERE recipient_key='one-recipient'");
  const winner = sameOrder.rows[0].order_id;
  assert.equal(await claim(winner),0);
  await db.query("UPDATE draft_sale_orders SET status='refunded',refunded_cents=15000 WHERE id=$1",[winner]);
  assert.equal(await claim(winner),0);
  await order('after-refund','one-recipient');
  assert.equal(await claim('after-refund'),0);
  for (const [name,options] of [
    ['cancelled',{status:'cancelled'}], ['refund',{status:'refunded',refunded:15000}],
    ['partial-refund',{refunded:500}], ['disputed',{disputed:true}], ['unpaid',{paid:false}],
    ['not-received',{delivered:false}], ['unverified',{verified:false}], ['legacy',{policy:'legacy'}],
    ['cash-trade',{kind:'cash_and_trade'}], ['bad-fee',{fee:751}],
  ]) {
    await order(name,'second-recipient',options);
    assert.equal(await claim(name),0,name);
  }
  await order('missing-key',null);
  assert.equal(await claim('missing-key'),0);
  await order('eligible-after-cancelled','second-recipient',{amount:14999});
  assert.equal(await claim('eligible-after-cancelled'),750);
  await order('independent','third-recipient',{amount:10000});
  assert.equal(await claim('independent'),500);
  await order('same-order','fourth-recipient',{amount:10000});
  const repeats = await Promise.all(Array.from({length:16},()=>claim('same-order')));
  assert.equal(repeats.filter(x=>x===500).length,1);
  await order('rollback-order','fifth-recipient',{amount:10000});
  await db.exec('BEGIN');
  assert.equal(await claim('rollback-order'),500);
  await db.exec('ROLLBACK');
  await order('after-rollback','fifth-recipient',{amount:10000});
  assert.equal(await claim('after-rollback'),500);
  assert.equal(await claim('rollback-order'),0);
  const rows = (await db.query('SELECT recipient_key,order_id,credit_cents FROM draft_first_sale_credits ORDER BY recipient_key')).rows;
  assert.equal(rows.length,5);
  assert.equal(rows.reduce((sum,row)=>sum+Number(row.credit_cents),0),3000);
  console.log('PASS: 32 concurrent purchase submissions, 1 unique claim; 16 same-order requests, 1 unique claim; rollback, replay, cancellation, pre/post-completion refund, dispute, delivery, verification, legacy, cash+trade, fee mismatch, independent recipients. 5 immutable credits, no payment calls.');
  console.log('PGlite executes requests on a single local Postgres engine; independent-session lock/deadlock and provider identity verification remain pre-activation gates.');
} finally { await db.close(); }
