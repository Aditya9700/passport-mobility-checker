import { neon, Client } from '@neondatabase/serverless';
import metadata from '../apps/web/assets/metadata.json' with { type: 'json' };
import { slug } from '../apps/api/slug.ts';
import { adminRequest, authorize } from './private.mjs';
import { schedule } from './schedule.mjs';
const codes = new Map(metadata.map((c) => [slug(c.name), c.code]));
export async function connected(url, work) {
  if (!['pc_editor', 'pc_monitor'].includes(new URL(url).username)) throw Error('Invalid role');
  const db = new Client({
    connectionString: url,
    connectionTimeoutMillis: 4000,
    query_timeout: 6500,
  });
  try {
    await db.connect();
    return await work(db);
  } finally {
    await db.end();
  }
}
export async function handle(request, env, ctx) {
  const url = new URL(request.url),
    path = url.pathname;
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex', Vary: 'Origin' };
  const send = (data, status = 200) => Response.json(data, { headers, status });
  const fail = () => {
    headers['Retry-After'] = '30';
    return send({ error: 'Unavailable' }, 503);
  };
  try {
    if (
      env.LIMIT &&
      !(await env.LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'local' })).success
    )
      return send({ error: 'Rate limited' }, 429);
    if (env.EDITOR_HOST) {
      const actor = await authorize(request, env);
      if (!actor) return send({ error: 'Forbidden' }, 403);
      return await adminRequest(request, env, actor, send, connected);
    }
    if (!env.SITE || request.method !== 'GET' || url.search)
      return send({ error: 'Not found' }, 404);
    const origin = request.headers.get('Origin');
    if (origin && origin !== env.SITE) return send({ error: 'Forbidden' }, 403);
    headers['Access-Control-Allow-Origin'] = env.SITE;
    if (path === '/health') return send({ ok: true });
    const match = /^\/api\/(visa|guides|passports)\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(path);
    const from = codes.get(match?.[2]),
      to = codes.get(match?.[3]);
    if (!from || from === to || (match[1] === 'passports' ? !!match[3] : !to))
      return send({ error: 'Unknown route' }, 404);
    if (!env.READER_URL || new URL(env.READER_URL).username !== 'pc_reader') return fail();
    const sql = neon(env.READER_URL, { fetchOptions: { signal: AbortSignal.timeout(5500) } });
    const [meta] = await sql`select * from public_release`;
    if (!meta) return fail();
    const key = new Request(
      url.origin +
        path +
        '?revision=' +
        meta.revision +
        '&day=' +
        new Date().toISOString().slice(0, 10),
    );
    const cache =
      !request.headers.has('Authorization') && !request.headers.has('Cookie')
        ? globalThis.caches?.default
        : null;
    const hit = await cache?.match(key);
    if (hit) return send(await hit.json());
    const rows =
      match[1] === 'guides'
        ? await sql`select * from public_guides where origin=${from} and dest=${to}`
        : await sql`select * from public_entry where origin=${from} and (${to || null}::text is null or dest=${to || null}) order by dest limit 199`;
    if (!rows.length && match[1] === 'guides') return send({ error: 'No approved guide' }, 404);
    if (rows.length !== (to ? 1 : 198)) return fail();
    const result = { release: meta.revision, asOf: meta.snapshot, origin: from };
    const destinations = {};
    for (const r of rows)
      destinations[r.dest] = {
        status: r.status,
        stayDays: r.stay_days,
        conditions: r.conditions,
        authorization: r.auth_type,
        verification: r.verification,
        sourceUrl: r.evidence,
        checkedAt: r.verified,
        validFrom: r.starts,
        validTo: r.ends,
        expired: r.expired,
        reviewDue: r.review_due,
      };
    if (to) Object.assign(result, { destination: to }, destinations[to]);
    else {
      result.destinations = destinations;
      result.total = rows.length;
      result.counts = {};
      for (const r of rows) result.counts[r.status] = (result.counts[r.status] || 0) + 1;
      result.known = result.total - (result.counts.unknown || 0);
      result.score =
        result.known === 198
          ? rows.filter((r) => ['free', 'arrival', 'eta'].includes(r.status)).length
          : null;
    }
    if (JSON.stringify(result).length > 256000) return fail();
    if (cache && rows.every((r) => r.status !== 'unknown' && !r.expired))
      ctx.waitUntil(
        cache.put(
          key,
          Response.json(result, { headers: { 'Cache-Control': 'public,max-age=60' } }),
        ),
      );
    return send(result);
  } catch {
    return fail();
  }
}
export default {
  fetch: handle,
  scheduled(event, env, ctx) {
    ctx.waitUntil(connected(env.MONITOR_URL, (db) => schedule(db, event, env)));
  },
};
