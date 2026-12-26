import { Type, type Static } from '@sinclair/typebox';
import type { Client, Pool, PoolClient } from 'pg';
import { randomUUID } from 'node:crypto';

export class ReviewError extends Error {}
const optionalDate = Type.Union([Type.String({ format: 'date' }), Type.Null()]);
const id = Type.String({ format: 'uuid' });
export const edit = Type.Object(
  {
    base: Type.Union([id, Type.Null()]),
    candidate: Type.Optional(id),
    status: Type.String({
      pattern: '^(free|arrival|eta|evisa|required|conditional|restricted|unknown)$',
    }),
    stay: Type.Union([Type.Integer({ minimum: 1, maximum: 3650 }), Type.Null()]),
    auth_type: Type.String({ maxLength: 100 }),
    conditions: Type.String({ maxLength: 1500 }),
    evidence: Type.Union([
      Type.Null(),
      Type.String({ format: 'uri', pattern: '^https://', maxLength: 2048 }),
    ]),
    verified: optionalDate,
    starts: optionalDate,
    ends: optionalDate,
    note: Type.String({ pattern: '\\S', maxLength: 500 }),
    confirmed: Type.Optional(Type.Literal(true)),
  },
  { additionalProperties: false },
);

export type Database = Client | Pool;
type Connection = Client | PoolClient;
export async function atomic<T>(db: Database, work: (client: Connection) => Promise<T>) {
  const client = 'totalCount' in db ? await db.connect() : db;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    if ('release' in client && typeof client.release === 'function') client.release();
  }
}

export async function lockRoute(db: Connection, dest: string) {
  await db.query("SELECT pg_advisory_xact_lock(hashtext('atlas-IN-' || $1))", [dest]);
  const country = await db.query("SELECT code FROM country WHERE code=$1 AND code<>'IN'", [dest]);
  if (!country.rowCount) throw new ReviewError('Unsupported destination');
  const current = await db.query("SELECT version FROM visa_current WHERE origin='IN' AND dest=$1", [
    dest,
  ]);
  return current.rows[0]?.version ?? null;
}

export async function publish(
  db: Database,
  dest: string,
  input: Static<typeof edit>,
  actor = 'admin',
) {
  const today = new Date().toISOString().slice(0, 10);
  const {
    status,
    stay,
    auth_type,
    conditions,
    evidence,
    verified,
    starts,
    ends,
    note,
    base,
    candidate,
  } = input;
  const url = evidence ? URL.parse(evidence) : null;
  if (
    (verified && (!input.confirmed || !evidence || verified > today)) ||
    (evidence &&
      (!url ||
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        !url.hostname.includes('.') ||
        /(^|\.)(travelnow\.info|wikipedia\.org|visamap\.app)$/.test(url.hostname))) ||
    (starts && starts > today) ||
    (ends && ends < today) ||
    (status === 'conditional' && !conditions.trim())
  )
    throw new ReviewError('Check evidence, conditions and applicable dates');
  return atomic(db, async (client) => {
    if (actor !== 'admin') await client.query("select set_config('app.actor',$1,true)", [actor]);
    if ((await lockRoute(client, dest)) !== base)
      throw new ReviewError('Version changed. Reload and review again.');
    const version = randomUUID();
    await client.query(
      `INSERT INTO visa_version
      (id,origin,dest,status,stay,auth_type,conditions,evidence,verified,starts,ends,note,editor)
      VALUES ($1,'IN',$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        version,
        dest,
        status,
        stay,
        auth_type.trim() || null,
        conditions.trim() || null,
        url?.href ?? null,
        verified,
        starts,
        ends,
        note,
        actor,
      ],
    );
    if (candidate) {
      const approval = await client.query(
        `UPDATE visa_candidate SET state='approved',reviewer=$6,reason=$4,decided=now(),published_version=$5
        WHERE id=$1 AND origin='IN' AND dest=$2 AND base IS NOT DISTINCT FROM $3 AND state='pending'`,
        [candidate, dest, base, note, version, actor],
      );
      if (!approval.rowCount) throw new ReviewError('Proposal changed. Reload and review again.');
    }
    await client.query(
      `INSERT INTO visa_current VALUES ('IN',$1,$2)
      ON CONFLICT(origin,dest) DO UPDATE SET version=excluded.version`,
      [dest, version],
    );
    await client.query(
      `UPDATE visa_candidate SET state='superseded',decided=now(),reviewer='admin',reason='New version published'
      WHERE origin='IN' AND dest=$1 AND state='pending'`,
      [dest],
    );
    return { version };
  });
}

export async function flag(db: Database, dest: string) {
  return atomic(db, async (client) => {
    const base = await lockRoute(client, dest);
    await client.query(
      `INSERT INTO visa_candidate(dest,base,kind,proposal,fingerprint)
      VALUES ($1,$2,'manual','Check current entry requirements',$3)`,
      [dest, base, randomUUID()],
    );
    return { ok: true };
  });
}
