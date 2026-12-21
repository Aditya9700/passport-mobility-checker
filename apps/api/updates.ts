import { createHash } from 'node:crypto';
import { get } from 'node:https';
import { lookup } from 'node:dns';
import { setTimeout as delay } from 'node:timers/promises';
import ipaddr from 'ipaddr.js';
import { parse } from 'csv-parse/sync';
import type { Client } from 'pg';
import { atomic, lockRoute } from './editor.ts';

type Source = {
  id: string;
  url: string;
  kind: string;
  dest: string;
  digest: string | null;
  etag: string | null;
};
type Response = { body: string; etag?: string };
const digest = (value: string) => createHash('sha256').update(value).digest('hex');
const hosts = new Set(['travelnow.info', 'www.gov.uk']);
async function download(source: Source): Promise<Response | null> {
  const url = new URL(source.url);
  if (
    url.protocol !== 'https:' ||
    !hosts.has(url.hostname) ||
    url.port ||
    url.username ||
    url.password
  )
    throw new Error('Unapproved endpoint');
  return new Promise((resolve, reject) => {
    const req = get(
      url,
      {
        agent: false,
        family: 4,
        signal: AbortSignal.timeout(12000),
        headers: {
          'User-Agent': 'AtlasPolicyMonitor/1.0',
          ...(source.etag ? { 'If-None-Match': source.etag } : {}),
        },
        lookup(host, options, callback) {
          lookup(host, { family: 4 }, (error, address) => {
            if (error || ipaddr.process(address).range() !== 'unicast')
              return callback(new Error('Unsafe or unresolved address'), '', 4);
            callback(null, address, 4);
          });
        },
      },
      (res) => {
        if (res.statusCode === 304 && source.digest) {
          res.resume();
          resolve(null);
          return;
        }
        if (res.statusCode !== 200) {
          res.destroy();
          reject(new Error('HTTP ' + res.statusCode));
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        res.on('error', reject);
        res.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > 5000000) res.destroy(new Error('Response too large'));
          else chunks.push(chunk);
        });
        res.on('end', () =>
          resolve({ body: Buffer.concat(chunks).toString('utf8'), etag: res.headers.etag }),
        );
      },
    );
    req.on('error', reject);
  });
}
async function fetchSource(source: Source) {
  try {
    return await download(source);
  } catch (error) {
    if (error instanceof Error && /^HTTP [34]/.test(error.message) && error.message !== 'HTTP 429')
      throw error;
    await delay(2500);
    return download(source);
  }
}

function observe(source: Source, body: string) {
  if (source.id === 'travelnow') {
    const rows: Record<string, string>[] = parse(body, {
      columns: true,
      bom: true,
      skip_empty_lines: true,
    });
    if (
      !rows.length ||
      rows.some((r) => !r.passport_iso2 || !r.destination_iso2 || !r.date || !r.from || !r.to)
    )
      throw new Error('Invalid change feed');
    const latest = new Map<string, string>();
    for (const record of rows
      .filter((r) => r.passport_iso2 === 'IN')
      .sort((a, b) => a.date.localeCompare(b.date))) {
      latest.set(
        record.destination_iso2,
        [record.date, record.from + ' → ' + record.to, record.effective_date]
          .filter(Boolean)
          .join(' · '),
      );
    }
    return [...latest].map(([dest, text]) => ({
      dest,
      text,
      proposal: 'TravelNow change codes · ' + text + ' · verify with the destination authority',
      url: source.url,
    }));
  }
  const document = JSON.parse(body);
  if (
    document.base_path !== new URL(source.url).pathname.slice('/api/content'.length) ||
    typeof document.details?.body !== 'string' ||
    Object.keys(document.withdrawn_notice ?? {}).length
  )
    throw new Error('Unexpected official document');
  const text = document.details.body
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length < 500 || !/visa/i.test(text)) throw new Error('Incomplete official document');
  return [
    {
      dest: source.dest,
      text,
      proposal: 'Review UK visa guidance against the current policy',
      url: source.url.replace('/api/content/', '/'),
    },
  ];
}

async function check(db: Client, source: Source, response: Response | null) {
  const items = response ? observe(source, response.body) : [];
  const hash = response ? digest(JSON.stringify(items)) : source.digest;
  return atomic(db, async (client) => {
    let count = 0;
    if (hash !== source.digest) {
      for (const item of items) {
        if (
          !(
            await client.query("SELECT code FROM country WHERE code=$1 AND code<>'IN'", [item.dest])
          ).rowCount
        )
          continue;
        const base = await lockRoute(client, item.dest);
        const inserted = await client.query(
          `INSERT INTO visa_candidate(dest,base,evidence,kind,proposal,fingerprint)
        VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING`,
          [
            item.dest,
            base,
            item.url,
            source.kind,
            item.proposal,
            digest(source.id + item.dest + item.text),
          ],
        );
        count += inserted.rowCount ?? 0;
      }
    }
    await client.query(
      'UPDATE visa_source SET checked=now(),error=null,digest=$2,etag=$3 WHERE id=$1',
      [source.id, hash, response ? response.etag : source.etag],
    );
    return count;
  });
}

export async function runUpdates(db: Client, fetcher = fetchSource, scheduledHour?: number) {
  const lock = "hashtext('atlas-update-IN')";
  if (!(await db.query('SELECT pg_try_advisory_lock(' + lock + ') AS acquired')).rows[0].acquired)
    return 'busy';
  let id: string | undefined;
  try {
    await db.query(
      "UPDATE visa_run SET state='failure',finished=now(),error='Interrupted' WHERE state='running'",
    );
    const queued = await db.query("SELECT id FROM visa_run WHERE state='queued'");
    const now = new Date();
    if (!queued.rowCount && scheduledHour !== undefined) {
      const due = new Date(now);
      due.setUTCHours(scheduledHour, 0, 0, 0);
      if (
        due > now ||
        (
          await db.query(
            'SELECT 1 FROM visa_run WHERE started >= $1 AND finished IS NOT NULL LIMIT 1',
            [due],
          )
        ).rowCount
      )
        return 'idle';
    }
    const run = queued.rowCount
      ? await db.query(
          "UPDATE visa_run SET state='running',started=now() WHERE state='queued' RETURNING id",
        )
      : await db.query("INSERT INTO visa_run(state) VALUES ('running') RETURNING id");
    id = run.rows[0].id;
    const sources = await db.query<Source>(
      "SELECT * FROM visa_source WHERE enabled AND origin='IN' ORDER BY id",
    );
    const errors: string[] = [];
    let count = 0;
    for (const source of sources.rows) {
      try {
        if (fetcher === fetchSource) await delay(1200);
        count += await check(db, source, await fetcher(source));
      } catch (error) {
        const message =
          error instanceof SyntaxError
            ? 'Invalid response'
            : error instanceof Error
              ? error.message.slice(0, 160)
              : 'Source check failed';
        errors.push(source.id + ' · ' + message);
        await db.query('UPDATE visa_source SET error=$2 WHERE id=$1', [source.id, message]);
      }
    }
    const reminders =
      await db.query(`INSERT INTO visa_candidate(dest,base,evidence,kind,proposal,fingerprint)
     SELECT c.dest,v.id,v.evidence,'review','Review verification date or approaching expiry',
     v.id::text || CASE WHEN ends<=timezone('UTC',now())::date+14 THEN '-expiry' ELSE '-stale' END
     FROM visa_current c JOIN visa_version v ON v.id=c.version WHERE c.origin='IN'
     AND (verified<=timezone('UTC',now())::date-30 OR ends<=timezone('UTC',now())::date+14) ON CONFLICT DO NOTHING`);
    count += reminders.rowCount ?? 0;
    const state =
      errors.length === 0
        ? 'success'
        : errors.length === sources.rows.length
          ? 'failure'
          : 'partial';
    await db.query(
      'UPDATE visa_run SET state=$2,finished=now(),checked=$3,candidates=$4,error=$5 WHERE id=$1',
      [id, state, sources.rows.length, count, errors.join('\n') || null],
    );
    return state;
  } catch (error) {
    if (id)
      await db.query(
        "UPDATE visa_run SET state='failure',finished=now(),error='Worker error' WHERE id=$1",
        [id],
      );
    throw error;
  } finally {
    await db.query('SELECT pg_advisory_unlock(' + lock + ')');
  }
}
