import Fastify from 'fastify';
import { Type } from '@sinclair/typebox';
import { createHash } from 'node:crypto';
import type { Client, Pool } from 'pg';

const code = Type.String({ pattern: '^[A-Z]{2}$' });
const querystring = Type.Object(
  { release: Type.String({ format: 'uuid' }) },
  { additionalProperties: false },
);
const passport = Type.Object({ origin: code });
const detail = Type.Object({ origin: code, destination: code });
const prefix = '/api/v1';
type ReadRequest = {
  Querystring: { release: string };
  Params: { origin: string; destination?: string };
};

class ApiError extends Error {
  status: number;
  code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function buildApi(db: Client | Pool, approved?: () => Promise<Set<string>>) {
  const app = Fastify({
    exposeHeadRoutes: false,
    ajv: { customOptions: { removeAdditional: false } },
  });
  app.setErrorHandler((error, request, reply) => {
    let problem = new ApiError(503, 'UNAVAILABLE', 'Archive unavailable');
    if (error instanceof ApiError) problem = error;
    else if (error instanceof Error && 'validation' in error)
      problem = new ApiError(400, 'INVALID_REQUEST', 'Invalid country code or release');
    return reply.code(problem.status).send({
      error: {
        code: problem.code,
        message: problem.message,
        requestId: request.id,
        retryable: problem.status === 503,
      },
    });
  });
  app.setNotFoundHandler(() => {
    throw new ApiError(404, 'NOT_FOUND', 'Unknown endpoint');
  });
  app.addHook('onSend', async (request, reply, payload) => {
    if (/^\/(admin|api\/)/.test(request.url)) reply.header('X-Robots-Tag', 'noindex');
    if (
      reply.statusCode !== 200 ||
      typeof payload !== 'string' ||
      request.url.startsWith('/health/') ||
      request.url.startsWith('/admin')
    ) {
      reply.header('Cache-Control', 'no-store');
      return payload;
    }
    const tag = '"' + createHash('sha256').update(payload).digest('hex') + '"';
    reply.header('Cache-Control', 'private, no-cache').header('ETag', tag);
    if (request.headers['if-none-match'] === tag) {
      reply.code(304).removeHeader('content-type');
      return null;
    }
    return payload;
  });

  app.get(prefix + '/visa-routes', async () =>
    approved
      ? []
      : (
          await db.query(
            'SELECT visa,dest,rule,revision FROM visa_route_override ORDER BY visa,dest',
          )
        ).rows,
  );

  async function active(requested?: string) {
    const { rows } = await db.query(`SELECT d.id AS release,d.profile,d.as_of::text AS "asOf",
        d.scoring_version AS "scoringVersion",d.source_url AS attribution,
        ARRAY(SELECT code FROM country ORDER BY code) AS "countryCodes",
        NOT EXISTS (SELECT 1 FROM resolved_policy WHERE dataset_id=d.id AND origin='IN' AND status='unknown')
        AND (SELECT count(*) FROM policy WHERE dataset_id=d.id AND origin<>'IN' AND status<>'unknown')
          = (SELECT (count(*)-1)^2 FROM country) AS "rankingsAvailable"
      FROM publication p JOIN dataset d ON d.id=p.dataset_id
      JOIN archive_history h ON h.dataset_id=d.id WHERE d.profile='archive-v1'`);
    const data = rows[0];
    if (requested && requested.toLowerCase() !== data?.release) {
      const history = await db.query('SELECT 1 FROM archive_history WHERE dataset_id=$1', [
        requested,
      ]);
      if (history.rowCount) throw new ApiError(410, 'RETIRED', 'Archive retired');
      throw new ApiError(404, 'UNKNOWN_RELEASE', 'Unknown release');
    }
    if (!data) throw new ApiError(503, 'UNAVAILABLE', 'No active archive');
    return {
      ...data,
      ...(approved
        ? { rankingsAvailable: false, mode: 'public', attribution: null }
        : { mode: 'archive' }),
      reviewBy: null,
    };
  }

  app.get('/health/live', async () => ({ status: 'ok' }));
  app.get('/health/ready', async (_, reply) => {
    try {
      await active();
      return { status: 'ok' };
    } catch {
      return reply.code(503).send({ status: 'unavailable' });
    }
  });
  app.get(prefix + '/manifest', async () => active());
  app.get<ReadRequest>(prefix + '/rankings', { schema: { querystring } }, async (request) => {
    const { release, rankingsAvailable } = await active(request.query.release);
    if (!rankingsAvailable) return { release, available: false, reason: 'incomplete', items: [] };
    const result = await db.query(
      `SELECT origin AS code,score,rank FROM resolved_rankings
      WHERE dataset_id=$1 ORDER BY rank,origin`,
      [release],
    );
    return { release, available: true, reason: null, items: result.rows };
  });

  async function readPassport(request: ReadRequest['Params'], requested: string) {
    const { origin, destination } = request;
    if (origin === destination)
      throw new ApiError(400, 'SELF_ROUTE', 'Choose a different destination');
    const data = await active(requested);
    if (
      !data.countryCodes.includes(origin) ||
      (destination && !data.countryCodes.includes(destination))
    )
      throw new ApiError(404, 'UNKNOWN_COUNTRY', 'Unknown country');
    const { release } = data;
    const { rows } = await db.query(
      `SELECT dest,status,stay_days AS "stayDays",verification,version,conditions,auth_type AS "authorization",
          evidence AS "sourceUrl", verified::text AS "checkedAt",starts::text AS "validFrom",
          ends::text AS "validTo",expired,review_due AS "reviewDue" FROM resolved_policy
      WHERE dataset_id=$1 AND origin=$2 AND ($3::text IS NULL OR dest=$3) ORDER BY dest`,
      [release, origin, destination],
    );
    const total = data.countryCodes.length - 1;
    if (rows.length !== (destination ? 1 : total))
      throw new ApiError(503, 'INCOMPLETE', 'Missing archive records');
    if (approved) {
      const versions = origin === 'IN' ? await approved() : new Set<string>();
      for (const [i, r] of rows.entries())
        if (!versions.has(r.version))
          rows[i] = {
            dest: r.dest,
            status: 'unknown',
            verification: 'unavailable',
            version: null,
            stayDays: null,
            conditions: null,
            authorization: null,
            sourceUrl: null,
            checkedAt: null,
            validFrom: null,
            validTo: null,
            expired: false,
            reviewDue: false,
          };
    }
    if (destination) {
      const { dest, ...policy } = rows[0];
      return {
        release,
        origin,
        destination,
        ...policy,
        fee: null,
        sourceUrl: policy.verification === 'dataset' ? data.attribution : policy.sourceUrl,
        reviewBy: null,
      };
    }
    const counts: Record<string, number> = {
      free: 0,
      arrival: 0,
      eta: 0,
      evisa: 0,
      required: 0,
      restricted: 0,
      unknown: 0,
    };
    const destinations: Record<string, unknown> = {};
    for (const { dest, ...policy } of rows) {
      counts[policy.status] = (counts[policy.status] ?? 0) + 1;
      destinations[dest] = policy;
    }
    const score = data.rankingsAvailable ? counts.free + counts.arrival + counts.eta : null;
    return { release, origin, total, known: total - counts.unknown, counts, score, destinations };
  }
  app.get<ReadRequest>(
    prefix + '/passports/:origin',
    { schema: { params: passport, querystring } },
    (request) => readPassport(request.params, request.query.release),
  );
  app.get<ReadRequest>(
    prefix + '/passports/:origin/destinations/:destination',
    { schema: { params: detail, querystring } },
    (request) => readPassport(request.params, request.query.release),
  );
  return app;
}
