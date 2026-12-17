import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { Client } from 'pg';
import { countries, csv, parseArchive } from './archive.ts';
import { activateArchive, migrate, seedArchive } from './database.ts';
import { buildApi } from './api.ts';

test('rejects duplicate, missing and invalid cells and names', () => {
  const lines = csv.trimEnd().split('\n');
  const header = lines[0].split(',');
  header[1] = header[2];
  assert.throws(
    () => parseArchive([header.join(','), ...lines.slice(1)].join('\n')),
    /Duplicate destination/,
  );
  assert.throws(
    () => parseArchive([...lines.slice(0, -1), lines[1]].join('\n')),
    /Duplicate passport/,
  );
  assert.throws(() => parseArchive(lines.slice(0, -1).join('\n')), /dimensions/);
  assert.throws(() => parseArchive(csv.replace('-1', '1')), /home marker/);
  for (const token of ['', 'bogus', '-1', '-2', '0'])
    assert.throws(() => parseArchive(csv.replace('visa required', token)), /Invalid policy/);
});

// Execute the existing browser calculations without starting the DOM or map.
function frontendReference() {
  const app = readFileSync(new URL('../web/app.js', import.meta.url), 'utf8');
  const d3 = createRequire(import.meta.url)('../web/assets/d3.min.js');
  const matrix: Record<string, Record<string, string>> = {};
  for (const row of d3.csvParse(csv)) matrix[row.Passport] = row;
  const functions = app.slice(app.indexOf('function access('), app.indexOf('let manifest,'));
  const ranking = app.slice(
    app.indexOf('rankings = countries'),
    app.indexOf('});', app.indexOf('rankings.forEach(')) + 3,
  );
  return runInNewContext(`${functions}\nlet rankings;\n${ranking}\n({access,rankings,matrix})`, {
    apiMode: false,
    countries,
    matrix,
  });
}

test('private PostgreSQL archive matches every frontend route, score and dense rank', async () => {
  const connectionString = process.env.ATLAS_PRIVATE_DATABASE_URL;
  assert.ok(connectionString, 'Set ATLAS_PRIVATE_DATABASE_URL to run PostgreSQL tests');
  const db = new Client({ connectionString });
  const schema = 'atlas_test_' + randomUUID().replaceAll('-', '');
  await db.connect();
  try {
    await db.query('CREATE SCHEMA ' + schema);
    await db.query('SET search_path TO ' + schema);
    await migrate(db);
    await migrate(db);
    await db.query(`ALTER TABLE policy ADD CONSTRAINT simulate_failure CHECK (origin <> 'IN')`);
    await assert.rejects(seedArchive(db), { code: '23514' });
    for (const table of ['dataset', 'country', 'policy', 'publication'])
      assert.equal((await db.query('SELECT 1 FROM ' + table)).rowCount, 0);
    await db.query('ALTER TABLE policy DROP CONSTRAINT simulate_failure');
    const id = await seedArchive(db);
    assert.equal(await seedArchive(db), id);
    assert.equal((await db.query('SELECT * FROM dataset')).rowCount, 1);
    assert.equal((await db.query('SELECT * FROM publication')).rowCount, 0);
    const reference = frontendReference();
    await verifyApi(db, id, reference);
    const names = new Map(countries.map((c) => [c.code, c.name]));
    const routes = await db.query('SELECT * FROM policy');
    assert.equal(routes.rowCount, 39402);
    const totals: Record<string, number> = {};
    const india: Record<string, number> = {};
    for (const row of routes.rows) {
      const from = names.get(row.origin)!;
      const to = names.get(row.dest)!;
      assert.equal(row.dataset_id, id);
      assert.equal(row.status, reference.access(to, from), from + ' to ' + to);
      assert.equal(row.stay_days, Number(reference.matrix[from][to]) || null);
      totals[row.status] = (totals[row.status] ?? 0) + 1;
      if (row.origin === 'IN') india[row.status] = (india[row.status] ?? 0) + 1;
    }
    assert.deepEqual(totals, {
      free: 12871,
      arrival: 6053,
      eta: 819,
      evisa: 6704,
      required: 12921,
      restricted: 34,
    });
    assert.deepEqual(india, { free: 27, arrival: 28, eta: 3, evisa: 47, required: 93 });
    const ranks = await db.query('SELECT * FROM archive_rankings');
    assert.equal(ranks.rowCount, 199);
    for (const row of ranks.rows) {
      const expected = reference.rankings.find((c: { code: string }) => c.code === row.origin);
      assert.equal(row.score, expected.score, row.origin);
      assert.equal(row.rank, expected.rank, row.origin);
      if (row.origin === 'IN')
        assert.deepEqual([row.score, Math.round((row.score / 198) * 100), row.rank], [58, 29, 69]);
    }
  } finally {
    try {
      await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await db.end();
    }
  }
});

async function verifyApi(db: Client, id: string, reference: ReturnType<typeof frontendReference>) {
  const app = buildApi(db);
  const get = (path: string) => app.inject('/api/v1' + path);
  const release = '?release=' + id;
  try {
    assert.equal((await app.inject('/health/live')).statusCode, 200);
    assert.equal((await app.inject('/health/ready')).statusCode, 503);
    assert.equal((await get('/manifest')).statusCode, 503);
    assert.equal((await get('/rankings' + release)).statusCode, 404);
    assert.equal(await activateArchive(db), id);
    assert.equal((await app.inject('/health/ready')).statusCode, 200);
    const manifest = (await get('/manifest')).json();
    assert.equal(manifest.release, id);
    assert.equal(manifest.mode, 'archive');
    assert.equal(manifest.asOf, '2025-01-12');
    assert.equal(manifest.countryCodes.length, 199);
    assert.equal(manifest.rankingsAvailable, true);
    const ranks = (await get('/rankings' + release)).json();
    assert.equal(ranks.items.length, 199);
    for (const { name, code, score, rank } of reference.rankings) {
      assert.deepEqual(
        ranks.items.find((item: { code: string }) => item.code === code),
        { code, score, rank },
      );
      const row = (await get('/passports/' + code + release)).json();
      assert.equal(row.origin, code);
      assert.equal(row.release, id);
      assert.equal(row.score, score);
      assert.equal(row.known, 198);
      assert.equal(row.total, 198);
      assert.equal(Object.keys(row.destinations).length, 198);
      const counts: Record<string, number> = {
        free: 0,
        arrival: 0,
        eta: 0,
        evisa: 0,
        required: 0,
        restricted: 0,
        unknown: 0,
      };
      for (const dest of countries) {
        if (dest.code === code) continue;
        const status = reference.access(dest.name, name);
        counts[status]++;
        const stayDays = Number(reference.matrix[name][dest.name]) || null;
        assert.deepEqual(row.destinations[dest.code], { status, stayDays });
        if (code === 'IN' || dest.code === 'IN') {
          const info = (
            await get('/passports/' + code + '/destinations/' + dest.code + release)
          ).json();
          assert.deepEqual(info, {
            origin: code,
            destination: dest.code,
            release: id,
            status,
            stayDays,
            fee: null,
            conditions: null,
            sourceUrl: manifest.attribution,
            checkedAt: null,
            validFrom: null,
            validTo: null,
            reviewBy: null,
          });
        }
      }
      assert.deepEqual(row.counts, counts);
    }
    for (const [path, status] of [
      ['/rankings', 400],
      ['/rankings?release=bad', 400],
      ['/passports/in' + release, 400],
      ['/passports/IN/destinations/IN' + release, 400],
      ['/passports/ZZ' + release, 404],
      ['/passports/IN/destinations/ZZ' + release, 404],
      ['/rankings?release=' + randomUUID(), 404],
    ] as const) {
      const response = await get(path);
      assert.equal(response.statusCode, status, path);
      assert.ok(response.json().error.requestId);
      assert.equal(response.headers['cache-control'], 'no-store');
    }
    const url = '/api/v1/passports/IN' + release;
    const etag = (await app.inject(url)).headers.etag!;
    const conditional = () => app.inject({ url, headers: { 'if-none-match': etag } });
    assert.equal((await conditional()).statusCode, 304);
    await db.query('BEGIN');
    try {
      await db.query(
        "UPDATE policy SET status='unknown',stay_days=NULL WHERE origin='IN' AND dest='TH'",
      );
      assert.equal((await get('/rankings' + release)).json().available, false);
      assert.equal((await app.inject(url)).json().score, null);
      assert.equal((await get('/passports/IN/destinations/TH' + release)).json().status, 'unknown');
      await db.query('DELETE FROM publication');
      assert.equal((await conditional()).statusCode, 410);
    } finally {
      await db.query('ROLLBACK');
    }
  } finally {
    await app.close();
  }
}
