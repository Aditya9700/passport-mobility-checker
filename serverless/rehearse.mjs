import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { publish } from '../apps/api/editor.ts';
import { schedule } from './schedule.mjs';
const keys = JSON.parse(readFileSync(process.env.PRIVATE_FILE));
if (!process.env.PRIVATE_FILE.endsWith('stage.json')) throw Error('Requires staging');
const { Client } = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');
for (const role of ['EDITOR', 'MONITOR', 'READER']) {
  const db = new Client({ connectionString: keys[role + '_URL'] });
  await db.connect();
  const query = db.query.bind(db);
  try {
    await query('BEGIN');
    db.query = (sql, ...args) =>
      ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(sql) ? Promise.resolve() : query(sql, ...args);
    if (role === 'EDITOR') {
      const before = (await query('select revision from release_state')).rows[0];
      const input = {
        status: 'unknown',
        base: null,
        stay: null,
        conditions: '',
        auth_type: '',
        evidence: null,
        verified: null,
        starts: null,
        ends: null,
        note: 'Rollback test',
      };
      const change = await publish(db, 'JP', input, 'staging-test');
      assert.ok(change.version);
      assert.equal(
        +(await query('select revision from release_state')).rows[0].revision,
        +before.revision + 1,
      );
      await assert.rejects(() => publish(db, 'JP', input), /Version changed/);
    } else if (role === 'MONITOR') {
      const run = () =>
        schedule(
          db,
          { cron: '30 3 * * *' },
          { DISPATCH_TOKEN: 'fixture' },
          async () => new Response('failure', { status: 503 }),
        );
      await run();
      await run();
      assert.equal((await query('select count(*) n from daily_job')).rows[0].n, '1');
      assert.equal((await query('select attempts from release_state')).rows[0].attempts, 1);
    } else {
      assert.equal((await query('select count(*) n from public_entry')).rows[0].n, '39402');
      await assert.rejects(
        () => query('select * from visa_candidate'),
        (e) => e.code === '42501',
      );
    }
    console.log(role, 'passed');
  } finally {
    await query('ROLLBACK');
    await db.end();
  }
}
