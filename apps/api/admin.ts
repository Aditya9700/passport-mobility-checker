import session from '@fastify/secure-session';
import rateLimit from '@fastify/rate-limit';
import { compare } from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { Type, type Static } from '@sinclair/typebox';
import type { FastifyInstance } from 'fastify';
import { edit, flag, publish, ReviewError, type Database } from './editor.ts';
declare module '@fastify/secure-session' {
  interface SessionData {
    admin: boolean;
  }
}

const params = Type.Object({ dest: Type.String({ pattern: '^[A-Z]{2}$' }) });
const routeChange = Type.Object(
  {
    visa: Type.String({ pattern: '^(us|schengen|uk)$' }),
    dest: Type.String({ pattern: '^[A-Z]{2,3}$' }),
    revision: Type.Integer({ minimum: 0, maximum: 2147483646 }),
    rule: Type.Union([
      Type.Null(),
      Type.Object(
        {
          status: Type.String({
            pattern: '^(held|free|arrival|evisa|eta|transit|conditional|required)$',
          }),
          stay: Type.String({ pattern: '\\S', maxLength: 120 }),
          conditions: Type.String({ maxLength: 1500 }),
          source: Type.Union([
            Type.Null(),
            Type.String({ format: 'uri', pattern: '^https://', maxLength: 2048 }),
          ]),
        },
        { additionalProperties: false },
      ),
    ]),
  },
  { additionalProperties: false },
);
export async function admin(
  app: FastifyInstance,
  options: { db: Database; hash: string; secure: boolean; hour: number },
) {
  const { db, hash, secure, hour } = options;
  await app.register(session, {
    key: randomBytes(32),
    expiry: 3600,
    cookie: { httpOnly: true, secure, sameSite: 'strict', path: '/admin', maxAge: 3600 },
  });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  app.setErrorHandler((error: Error & { statusCode?: number }, req, reply) => {
    if (error instanceof ReviewError) return reply.code(409).send({ message: error.message });
    const status = error.statusCode ?? 500;
    return reply.code(status).send({
      message:
        status === 429
          ? 'Too many requests. Try again later.'
          : status === 400
            ? 'Check the submitted fields.'
            : 'Request failed.',
    });
  });
  app.addHook('onRequest', async (req, reply) => {
    reply
      .header('Cache-Control', 'no-store')
      .header(
        'Content-Security-Policy',
        "default-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
      );
    const route = req.routeOptions.url;
    if (
      req.method !== 'GET' &&
      (req.headers['x-atlas-editor'] !== '1' ||
        !req.headers['content-type']?.startsWith('application/json'))
    )
      return reply.code(403).send({ message: 'Invalid request' });
    if (
      !['/admin', '/admin/admin.js', '/admin/admin.css', '/admin/login'].includes(route ?? '') &&
      !req.session.get('admin')
    )
      return reply.code(401).send({ message: 'Sign in to continue' });
  });
  for (const file of ['admin.html', 'admin.js', 'admin.css']) {
    const mime =
      file === 'admin.js'
        ? 'application/javascript'
        : file === 'admin.css'
          ? 'text/css'
          : 'text/html';
    app.get(file === 'admin.html' ? '/admin' : '/admin/' + file, async (_, reply) =>
      reply
        .type(mime + '; charset=utf-8')
        .send(await readFile(new URL('./admin/' + file, import.meta.url))),
    );
  }
  app.post<{ Body: { password: string } }>(
    '/admin/login',
    {
      config: { rateLimit: { max: 5, timeWindow: '1 minute' } },
      schema: { body: Type.Object({ password: Type.String({ minLength: 1, maxLength: 72 }) }) },
    },
    async (req, reply) => {
      if (!(await compare(req.body.password, hash)))
        return reply.code(401).send({ message: 'Invalid password' });
      req.session.regenerate();
      req.session.set('admin', true);
      return { ok: true };
    },
  );
  app.post('/admin/logout', async (req) => {
    req.session.delete();
    return { ok: true };
  });
  app.put<{ Body: Static<typeof routeChange> }>(
    '/admin/visa-routes',
    { schema: { body: routeChange } },
    async (req, reply) => {
      const { visa, dest, rule, revision } = req.body;
      if (
        dest === 'IN' ||
        !(
          (await db.query('SELECT 1 FROM country WHERE code::text=$1', [dest])).rowCount ||
          [
            'AW',
            'AI',
            'BON',
            'CW',
            'MF',
            'BM',
            'TC',
            'KY',
            'GI',
            'SAB',
            'SX',
            'EUX',
            'VG',
          ].includes(dest)
        )
      )
        return reply.code(400).send({ message: 'Choose a supported destination.' });
      const result =
        revision === 0
          ? await db.query(
              'INSERT INTO visa_route_override (visa,dest,rule) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
              [visa, dest, rule],
            )
          : await db.query(
              'UPDATE visa_route_override SET rule=$3,revision=revision+1 WHERE visa=$1 AND dest=$2 AND revision=$4',
              [visa, dest, rule, revision],
            );
      if (!result.rowCount)
        throw new ReviewError('This route changed. Reopen Visa routes and try again.');
      return { ok: true };
    },
  );
  app.get(
    '/admin/policies',
    async () =>
      (
        await db.query(`SELECT c.name,c.code dest,coalesce(r.status,'unknown') status,r.stay_days stay,coalesce(r.verification,'unavailable') verification,r.verified::text,
    r.conditions,r.auth_type,r.evidence,r.starts::text,r.ends::text,r.expired,r.review_due,a.version base
    FROM country c LEFT JOIN visa_current a ON a.origin='IN' AND a.dest=c.code
    LEFT JOIN resolved_policy r ON r.origin='IN' AND r.dest=c.code AND r.dataset_id=(SELECT dataset_id FROM publication)
    WHERE c.code<>'IN' ORDER BY c.name`)
      ).rows,
  );
  app.get<{ Params: Static<typeof params> }>(
    '/admin/policies/:dest',
    { schema: { params } },
    async (req) =>
      (
        await db.query(
          `SELECT *,verified::text,starts::text,ends::text FROM visa_version WHERE origin='IN' AND dest=$1 ORDER BY published DESC`,
          [req.params.dest],
        )
      ).rows,
  );
  app.put<{ Params: Static<typeof params>; Body: Static<typeof edit> }>(
    '/admin/policies/:dest',
    { schema: { params, body: edit } },
    async (req) => publish(db, req.params.dest, req.body),
  );
  app.post<{ Params: Static<typeof params> }>(
    '/admin/flag/:dest',
    { schema: { params } },
    async (req) => flag(db, req.params.dest),
  );
  app.get(
    '/admin/changes',
    async () =>
      (
        await db.query(
          "SELECT * FROM visa_candidate WHERE origin='IN' AND state='pending' ORDER BY detected DESC",
        )
      ).rows,
  );
  app.post<{ Body: { id: string; reason: string } }>(
    '/admin/reject',
    {
      schema: {
        body: Type.Object({
          id: Type.String({ format: 'uuid' }),
          reason: Type.String({ pattern: '\\S', maxLength: 500 }),
        }),
      },
    },
    async (req) => {
      const result = await db.query(
        "UPDATE visa_candidate SET state='rejected',reason=$2,reviewer='admin',decided=now() WHERE id=$1 AND state='pending' AND origin='IN'",
        [req.body.id, req.body.reason],
      );
      if (!result.rowCount) throw new ReviewError('Proposal changed. Refresh the queue.');
      return { ok: true };
    },
  );
  app.get('/admin/runs', async () => ({
    hour,
    sources: (await db.query("SELECT * FROM visa_source WHERE origin='IN' ORDER BY id")).rows,
    runs: (await db.query('SELECT * FROM visa_run ORDER BY started DESC LIMIT 20')).rows,
  }));
  app.post<{ Body: { id: string; enabled: boolean } }>(
    '/admin/source',
    { schema: { body: Type.Object({ id: Type.String(), enabled: Type.Boolean() }) } },
    async (req) => {
      await db.query("UPDATE visa_source SET enabled=$2 WHERE origin='IN' AND id=$1", [
        req.body.id,
        req.body.enabled,
      ]);
      return { ok: true };
    },
  );
  app.post('/admin/run', async () => {
    await db.query(
      "INSERT INTO visa_run(state) SELECT 'queued' WHERE NOT EXISTS(SELECT 1 FROM visa_run WHERE state='running' AND started>now()-interval '10 minutes') ON CONFLICT DO NOTHING",
    );
    return { ok: true };
  });
}
