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
import { admin } from './admin.ts';
import { hash } from 'bcryptjs';
import { runUpdates } from './updates.ts';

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
  const functions =
    app.slice(app.indexOf('function baseAccess('), app.indexOf('function matchesFilter(')) +
    app.slice(app.indexOf('function counts('), app.indexOf('let manifest,'));
  const ranking = app.slice(
    app.indexOf('rankings = countries'),
    app.indexOf('});', app.indexOf('rankings.forEach(')) + 3,
  );
  return runInNewContext(`${functions}\nlet rankings;\n${ranking}\n({access,rankings,matrix})`, {
    apiMode: false,
    visaRoutes: new Map(),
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
    await verifyEditor(db, id);
  } finally {
    try {
      await db.query('DROP SCHEMA IF EXISTS ' + schema + ' CASCADE');
    } finally {
      await db.end();
    }
  }
});

async function verifyEditor(db: Client, id: string) {
  const app = buildApi(db);
  const password = randomUUID();
  app.register(admin, { db, hash: await hash(password, 4), secure: false, hour: 2 });
  try {
    const path = '/admin/policies/TH';
    const row = async () => (await app.inject('/api/v1/passports/IN?release=' + id)).json();
    assert.equal((await app.inject('/admin/policies')).statusCode, 401);
    assert.equal(
      (await app.inject({ method: 'POST', url: '/admin/login', payload: { password } })).statusCode,
      403,
    );
    const login = await app.inject({
      method: 'POST',
      url: '/admin/login',
      headers: { 'x-atlas-editor': '1' },
      payload: { password },
    });
    assert.equal(login.statusCode, 200, login.body);
    const headers = {
      cookie: login.headers['set-cookie']!.toString().split(';')[0],
      'x-atlas-editor': '1',
    };
    const send = (
      url: string,
      payload: Record<string, unknown> = {},
      method: 'POST' | 'PUT' = 'POST',
    ) => app.inject({ url, method, headers, payload });
    const list = async (url: string) => (await app.inject({ url, headers })).json();
    assert.equal((await list('/admin/policies')).length, 198);
    const before = await row();
    const route = '/admin/visa-routes';
    const rule = { status: 'arrival', stay: '14 days', conditions: 'Test', source: null };
    const add = { visa: 'us', dest: 'AE', revision: 0, rule };
    assert.equal(
      (
        await app.inject({
          method: 'PUT',
          url: route,
          headers: { 'x-atlas-editor': '1' },
          payload: add,
        })
      ).statusCode,
      401,
    );
    assert.equal((await send(route, { ...add, dest: 'IN' }, 'PUT')).statusCode, 400);
    assert.equal(
      (await send(route, { ...add, rule: { ...rule, source: 'http://example.org' } }, 'PUT'))
        .statusCode,
      400,
    );
    assert.equal((await send(route, add, 'PUT')).statusCode, 200);
    assert.equal((await send(route, add, 'PUT')).statusCode, 409);
    assert.equal(
      (await send(route, { ...add, revision: 1, rule: { ...rule, stay: '10 days' } }, 'PUT'))
        .statusCode,
      200,
    );
    assert.equal((await list('/api/v1/visa-routes'))[0].rule.stay, '10 days');
    assert.equal((await send(route, { ...add, revision: 2, rule: null }, 'PUT')).statusCode, 200);
    assert.equal((await list('/api/v1/visa-routes'))[0].rule, null);
    assert.deepEqual(await row(), before);
    const data = {
      status: 'conditional',
      base: null,
      stay: 10,
      auth_type: '',
      conditions: 'Test only',
      evidence: 'https://example.org/fixture',
      verified: '2025-01-01',
      starts: null,
      ends: null,
      note: 'Test only',
      confirmed: true,
    };
    assert.equal((await send(path, { ...data, confirmed: false }, 'PUT')).statusCode, 400);
    assert.equal((await send(path, { ...data, starts: '2099-01-01' }, 'PUT')).statusCode, 409);
    assert.equal((await send(path, { ...data, ends: '2020-01-01' }, 'PUT')).statusCode, 409);
    await send('/admin/flag/TH');
    const [lead] = await list('/admin/changes');
    assert.deepEqual(await row(), before);
    const first = await send(path, data, 'PUT');
    assert.equal(first.statusCode, 200, first.body);
    const after = await row();
    assert.equal(after.destinations.TH.verification, 'verified');
    assert.equal(after.destinations.TH.status, 'conditional');
    assert.equal(after.counts.conditional, 1);
    const ranks = (await app.inject('/api/v1/rankings?release=' + id)).json();
    assert.equal(ranks.items.find((r: { code: string }) => r.code === 'IN').score, after.score);
    assert.equal((await send(path, data, 'PUT')).statusCode, 409);
    const base = first.json().version;
    assert.equal((await send(path, { ...data, base, candidate: lead.id }, 'PUT')).statusCode, 409);
    await send('/admin/flag/TH');
    const [next] = await list('/admin/changes');
    assert.equal(
      (await send(path, { ...data, base, candidate: next.id, status: 'required' }, 'PUT'))
        .statusCode,
      200,
    );
    assert.equal((await list(path)).length, 2);
    await db.query("UPDATE visa_version SET ends='2025-01-02'");
    assert.equal((await row()).destinations.TH.verification, 'dataset');
    assert.equal((await row()).destinations.TH.expired, true);
    await db.query("UPDATE visa_source SET enabled=true WHERE id='travelnow'");
    const feed = async () => ({
      body: 'passport_iso2,destination_iso2,date,from,to\nIN,HK,2025-01-01,vr,vf\nUS,HK,2025-01-01,vr,vf',
    });
    assert.equal(await runUpdates(db, feed), 'success');
    const pending = await list('/admin/changes');
    assert.equal(pending.length, 2);
    const hk = pending.find((lead: { dest: string }) => lead.dest === 'HK');
    assert.equal(
      (await send('/admin/reject', { id: hk.id, reason: 'Fixture rejection' })).statusCode,
      200,
    );
    assert.equal(await runUpdates(db, feed), 'success');
    assert.equal((await list('/admin/changes')).length, 1);
    assert.equal(await runUpdates(db, async () => ({ body: '' })), 'failure');
    assert.equal((await list('/admin/changes')).length, 1);
    assert.equal((await row()).destinations.HK.verification, 'dataset');
    const other = new Client({ connectionString: process.env.ATLAS_PRIVATE_DATABASE_URL });
    await other.connect();
    try {
      await other.query("SELECT pg_advisory_lock(hashtext('atlas-update-IN'))");
      assert.equal(await runUpdates(db, feed), 'busy');
    } finally {
      await other.end();
    }
    assert.equal(await seedArchive(db), id);
    assert.equal((await list(path)).length, 2);
  } finally {
    await app.close();
  }
}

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
        assert.deepEqual(row.destinations[dest.code], {
          status,
          stayDays,
          verification: 'dataset',
          version: null,
          conditions: null,
          authorization: null,
          sourceUrl: null,
          checkedAt: null,
          validFrom: null,
          validTo: null,
          expired: false,
          reviewDue: false,
        });
        if (code === 'IN' || dest.code === 'IN') {
          const info = (
            await get('/passports/' + code + '/destinations/' + dest.code + release)
          ).json();
          assert.deepEqual(info, {
            verification: 'dataset',
            version: null,
            authorization: null,
            expired: false,
            reviewDue: false,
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
      await db.query("DELETE FROM policy WHERE origin='IN' AND dest='TH'");
      assert.equal(
        (await get('/passports/IN/destinations/TH' + release)).json().verification,
        'unavailable',
      );
      await db.query('DELETE FROM publication');
      assert.equal((await conditional()).statusCode, 410);
    } finally {
      await db.query('ROLLBACK');
    }
  } finally {
    await app.close();
  }
}
