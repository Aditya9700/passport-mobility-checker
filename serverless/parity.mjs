// Run on the direct, isolated staging connection before enabling any cloud writer.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { seedArchive } from '../apps/api/database.ts';
import { render } from '../apps/api/public.ts';
import { publish } from '../apps/api/editor.ts';
const { Client } = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');
const conn = new URL(process.env.STAGE_URL);
assert.equal(conn.hostname, process.env.STAGE_HOST);
conn.searchParams.set('sslmode', 'verify-full');
const db = new Client({ connectionString: conn.href });
await db.connect();
try {
  const first = await seedArchive(db);
  assert.equal(first, await seedArchive(db));
  const {
    rows: [report],
  } = await db.query(
    `select count(*)::int pairs,count(distinct(origin,dest))::int unique_pairs,
 count(*) filter(where origin=dest)::int self,
 (select count(*) from dataset)::int datasets from policy where dataset_id=$1`,
    [first],
  );
  assert.deepEqual(report, { pairs: 39402, unique_pairs: 39402, self: 0, datasets: 1 });
  console.log(report);
  const query = db.query.bind(db);
  await query('BEGIN');
  // Keep the real publication routine inside an outer rollback-only rehearsal.
  db.query = (sql, ...args) =>
    ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql) ? Promise.resolve() : query(sql, ...args);
  const today = new Date().toISOString().slice(0, 10);
  const input = {
    status: 'required',
    stay: null,
    conditions: 'Synthetic approval test',
    auth_type: '',
    evidence: 'https://example.org/fixture',
    verified: today,
    confirmed: true,
    starts: null,
    ends: null,
    note: 'Rollback fixture',
    base: null,
  };
  const current = await query("select version from visa_current where origin='IN' and dest='JP'");
  assert.equal(current.rowCount, 0);
  const candidate = await query(
    "insert into visa_candidate(dest,kind,proposal,fingerprint) values('JP','test','test',gen_random_uuid()::text) returning id",
  );
  const change = await publish(db, 'JP', { ...input, candidate: candidate.rows[0].id }, 'fixture');
  const guides = async () => (await query('select * from public_guides')).rows;
  const path = '/visa-requirements/india/japan/';
  assert.match(render(path, await guides(), true).body, /Synthetic approval test/);
  assert.ok(render('/passports/india/', await guides(), true).body.includes(path));
  assert.equal(
    (await query('select state from visa_candidate where id=$1', [candidate.rows[0].id])).rows[0]
      .state,
    'approved',
  );
  await query('update visa_version set ends=current_date-1 where id=$1', [change.version]);
  assert.equal(render(path, await guides(), true).status, 404);
  assert.equal(
    (await query("select status from public_entry where origin='IN' and dest='JP'")).rows[0].status,
    'unknown',
  );
  await query('ROLLBACK');
  assert.equal(
    (await query('select * from visa_version where id=$1', [change.version])).rowCount,
    0,
  );
  console.log('Approval, rendering, expiry and rollback passed');
} finally {
  await db.end();
}
