import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { Client } = createRequire(new URL('../apps/api/package.json', import.meta.url))('pg');
export async function readRelease(url) {
  if (!URL.canParse(url)) throw Error('Invalid export configuration');
  const conn = new URL(url);
  assert.equal(conn.username, 'pc_export');
  assert.ok(conn.hostname.endsWith('.neon.tech'));
  conn.searchParams.set('sslmode', 'verify-full');
  const db = new Client({ connectionString: conn.href, connectionTimeoutMillis: 8000 });
  try {
    await db.connect();
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const rows = async (view) => (await db.query('SELECT * FROM ' + view)).rows;
    const [meta] = await rows('public_release');
    const records = await rows('public_entry');
    assert.equal(records.length, 39402);
    const groups = new Map();
    for (const r of records) {
      if (!groups.has(r.origin)) groups.set(r.origin, []);
      groups.get(r.origin).push(r);
    }
    const guides = await rows('public_guides'),
      routes = await rows('public_routes');
    await db.query('COMMIT');
    return { groups, guides, routes, ...meta };
  } catch {
    throw Error('Unable to read a complete approved release');
  } finally {
    await db.end();
  }
}
