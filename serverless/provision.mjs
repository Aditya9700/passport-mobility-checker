import { createRequire } from 'node:module';
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
const { Client } = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');
const url = new URL(process.env.STAGE_URL);
if (url.hostname !== process.env.STAGE_HOST) throw Error('Verify target host');
if (!url.hostname.endsWith('.neon.tech') || url.hostname.includes('-pooler'))
  throw Error('Direct TLS required');
url.searchParams.set('sslmode', 'verify-full');
const db = new Client({ connectionString: url.href });
try {
  await db.connect();
  const {
    rows: [r],
  } = await db.query('select count(*) n from policy');
  if (+r.n !== 39402) throw Error('Restore first');
  const secrets = {};
  for (const role of ['reader', 'editor', 'monitor', 'export', 'publisher']) {
    const password = randomBytes(32).toString('hex');
    await db.query(`CREATE ROLE pc_${role} LOGIN PASSWORD '${password}' CONNECTION LIMIT 5`);
    await db.query(`ALTER ROLE pc_${role} SET statement_timeout='6s'`);
    const conn = new URL(url);
    conn.username = 'pc_' + role;
    conn.password = password;
    secrets[role.toUpperCase() + '_URL'] = conn.href;
  }
  writeFileSync(process.env.PRIVATE_FILE, JSON.stringify(secrets), { flag: 'wx', mode: 0o600 });
  await db.query(readFileSync(new URL('cloud.sql', import.meta.url), 'utf8'));
  await db.query(readFileSync(new URL('finish.sql', import.meta.url), 'utf8'));
  console.log('Applied cloud schema');
} catch (e) {
  console.error('Provision failed', e.code);
  process.exitCode = 1;
} finally {
  await db.end();
}
