import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const { Client } = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');
const url = new URL(process.env.PUBLISHER_URL);
assert.equal(url.username, 'pc_publisher');
url.searchParams.set('sslmode', 'verify-full');
const client = new Client({ connectionString: url.href, connectionTimeoutMillis: 6000 });
const manifest = JSON.parse(readFileSync('dist-pages/assets/release/manifest.json'));
const revision = manifest.release;
assert.match(revision, /^[0-9]+$/);
await client.connect();
try {
  const {
    rows: [state],
  } = await client.query('select * from release_state');
  assert.equal(state.revision, revision, 'Another release is pending. Rebuild.');
  assert.ok(BigInt(state.published) <= BigInt(revision));
  if (process.argv.includes('--confirm')) {
    let success = false;
    for (let i = 0; i < 15; i++) {
      await delay(5000);
      try {
        const res = await fetch(
          process.env.PUBLIC_ORIGIN + '/assets/release/manifest.json?check=' + Date.now(),
          { redirect: 'error', signal: AbortSignal.timeout(5000) },
        );
        if (res.ok && (await res.json()).release === revision) {
          success = true;
          break;
        }
      } catch {}
    }
    assert.ok(success, 'Release not confirmed');
    const update = await client.query(
      'update release_state set published=$1,attempts=0,failure=null,last_success=now() where revision=$1',
      [revision],
    );
    assert.equal(update.rowCount, 1);
  }
} finally {
  await client.end();
}
