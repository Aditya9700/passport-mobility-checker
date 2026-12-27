import { createRemoteJWKSet, jwtVerify } from 'jose';
import { publish, flag, ReviewError } from '../apps/api/editor.ts';
import { validEdit, validRoute } from '../apps/api/validate.ts';
let keys;
export async function authorize(req, e, verify = jwtVerify) {
  const u = new URL(req.url);
  if (
    !e.EDITOR_HOST ||
    u.origin !== 'https://' + e.EDITOR_HOST ||
    /\.(workers|pages)\.dev$/.test(u.hostname) ||
    !e.ACCESS_AUD ||
    !/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(e.ACCESS_ISSUER) ||
    !e.EDITORS
  )
    return;
  if (
    req.method !== 'GET' &&
    (req.headers.get('Origin') !== u.origin ||
      req.headers.get('X-Atlas-Editor') !== '1' ||
      !req.headers.get('content-type')?.startsWith('application/json'))
  )
    return;
  try {
    keys ??= createRemoteJWKSet(new URL('/cdn-cgi/access/certs', e.ACCESS_ISSUER));
    const { payload } = await verify(req.headers.get('Cf-Access-Jwt-Assertion'), keys, {
      issuer: e.ACCESS_ISSUER,
      audience: e.ACCESS_AUD,
      algorithms: ['RS256'],
      requiredClaims: ['exp', 'email', 'sub'],
    });
    if (e.EDITORS.split(',').includes(payload.email)) return payload.email;
  } catch {
    return;
  }
}
export async function adminRequest(req, e, actor, send, connected) {
  const path = new URL(req.url).pathname;
  const key = req.method + ' ' + path;
  if (
    req.method === 'GET' &&
    ['/admin', '/admin/admin.js', '/admin/admin.css', '/style.css', '/visa-rules.js'].includes(path)
  ) {
    const r = await e.UI.fetch(
      new URL(path === '/admin' ? '/admin/admin.html' : path, req.url).href,
    );
    return new Response(r.body, {
      status: r.status,
      headers: {
        'Content-Type': r.headers.get('Content-Type'),
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex',
        'Content-Security-Policy': "default-src 'self'; frame-ancestors 'none'; base-uri 'none'",
      },
    });
  }
  const bad = () => send({ message: 'Invalid request' }, 400);
  if (
    req.method !== 'GET' &&
    (!req.headers.has('content-length') || Number(req.headers.get('content-length')) > 12000)
  )
    return bad();
  let body = {};
  if (req.method !== 'GET') {
    try {
      const text = await req.text();
      if (text.length > 12000) return bad();
      body = JSON.parse(text);
      if (!body) return bad();
    } catch {
      return bad();
    }
  }
  try {
    return await connected(e.EDITOR_URL, async (db) => {
      const query = async (sql, args = []) => (await db.query(sql, args)).rows;
      await query("select set_config('app.actor',$1,false)", [actor]);
      const dest = path.split('/').at(-1);
      if (/^PUT \/admin\/policies\/[A-Z]{2}$/.test(key))
        return validEdit(body) ? send(await publish(db, dest, body, actor)) : bad();
      if (/^GET \/admin\/policies\/[A-Z]{2}$/.test(key))
        return send(
          await query(
            "select * from visa_version where origin='IN' and dest=$1 order by published desc",
            [dest],
          ),
        );
      if (/^POST \/admin\/flag\/[A-Z]{2}$/.test(key)) return send(await flag(db, dest));
      switch (key) {
        case 'GET /admin/policies':
          return send(
            await query(
              `SELECT c.name,r.dest,r.status,r.stay_days stay,r.verification,r.verified::text,r.conditions,r.auth_type,r.evidence,r.starts::text,r.ends::text,r.expired,r.review_due,a.version base FROM resolved_policy r JOIN publication USING(dataset_id) JOIN country c ON c.code=r.dest LEFT JOIN visa_current a ON a.origin=r.origin AND a.dest=r.dest WHERE r.origin='IN' ORDER BY c.name`,
            ),
          );
        case 'GET /api/v1/visa-routes':
          return send(await query('select * from visa_route_override'));
        case 'PUT /admin/visa-routes': {
          if (!validRoute(body) || body.dest === 'IN') return bad();
          const { revision, visa, dest, rule } = body;
          const r = await query(
            revision
              ? 'update visa_route_override set rule=$3,revision=revision+1 where visa=$1 and dest=$2 and revision=$4 returning revision'
              : 'insert into visa_route_override(visa,dest,rule) values($1,$2,$3) on conflict do nothing returning revision',
            revision ? [visa, dest, rule, revision] : [visa, dest, rule],
          );
          if (!r.length) throw new ReviewError('Reload and retry');
          return send({ ok: true });
        }
        case 'GET /admin/changes':
          return send(
            await query(
              "select * from visa_candidate where state='pending' order by detected desc limit 200",
            ),
          );
        case 'GET /admin/runs':
          return send({
            hour: 3,
            minute: 30,
            release: (await query('select * from release_state'))[0],
            sources: await query("select * from visa_source where kind='official'"),
            runs: await query('select * from visa_run order by started desc limit 20'),
          });
        case 'POST /admin/source':
          if (
            typeof body.enabled !== 'boolean' ||
            !(
              await query(
                "update visa_source set enabled=$2 where id=$1 and kind='official' returning id",
                [body.id, body.enabled],
              )
            ).length
          )
            return bad();
          break;
        case 'POST /admin/reject':
          if (
            !body.reason?.trim() ||
            body.reason.length > 500 ||
            !(
              await query(
                "update visa_candidate set state='rejected',reviewer=$2,reason=$3,decided=now() where id=$1 and state='pending' returning id",
                [body.id, actor, body.reason],
              )
            ).length
          )
            return bad();
          break;
        case 'POST /admin/run':
          await query("insert into visa_run(state) values('queued') on conflict do nothing");
          break;
        case 'POST /admin/logout':
          return send({ ok: true });
        default:
          return send({ message: 'Not found' }, 404);
      }
      return send({ ok: true });
    });
  } catch (err) {
    if (err instanceof ReviewError) return send({ message: err.message }, 409);
    throw err;
  }
}
