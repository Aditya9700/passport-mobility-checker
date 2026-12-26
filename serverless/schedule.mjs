import { createHash } from 'node:crypto';
import { atomic } from '../apps/api/editor.ts';
const official = new Map([
  [
    'hk-par',
    'https://www.immd.gov.hk/eng/services/visas/pre-arrival_registration_for_indian_nationals.html',
  ],
  ['jp-visa', 'https://www.in.emb-japan.go.jp/itpr_en/Visa.html'],
  [
    'uk-list',
    'https://www.gov.uk/api/content/guidance/immigration-rules/immigration-rules-appendix-visitor-visa-national-list',
  ],
  [
    'uk-carrier',
    'https://www.gov.uk/api/content/government/publications/uk-visa-requirements-list-for-carriers/uk-visa-requirements-for-international-carriers',
  ],
]);
const hash = (text) => createHash('sha256').update(text).digest('hex');
export async function observe(source, get = fetch) {
  if (!official.has(source.id) || source.url !== official.get(source.id))
    throw Error('Source blocked');
  const response = await get(source.url, {
    redirect: 'error',
    signal: AbortSignal.timeout(5000),
    headers: source.etag ? { 'If-None-Match': source.etag } : {},
  });
  if (response.status === 304 && source.digest) return null;
  if (!response.ok) throw Error('Source unavailable');
  let body = '';
  const decoder = new TextDecoder();
  for await (const part of response.body) {
    body += decoder.decode(part, { stream: true });
    if (body.length > 400000) throw Error('Oversized source');
  }
  body += decoder.decode();
  if (source.id.startsWith('uk-')) {
    const doc = JSON.parse(body);
    if (
      doc.base_path !== new URL(source.url).pathname.slice(12) ||
      doc.withdrawn_notice ||
      typeof doc.details?.body !== 'string'
    )
      throw Error('Unexpected layout');
    body = doc.details.body;
  }
  const text = body
    .replace(/<(script|style|nav|footer)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (text.length < 500 || !/visa|pre-arrival registration/i.test(text))
    throw Error('Unexpected layout');
  const topics = {
    registration: /registration|pre-arrival/i,
    duration: /days?|months?|duration/i,
    eligibility: /indian?|passport|eligib/i,
    application: /apply|application/i,
  };
  const signatures = Object.entries(topics).map(([, pattern]) =>
    hash(
      text
        .split(/[.!?]\s+/)
        .filter((line) => pattern.test(line))
        .join(' '),
    ),
  );
  const prior = source.digest?.split(':') || [];
  const changed =
    prior.length === 5
      ? Object.keys(topics).filter((key, i) => prior[i + 1] !== signatures[i])
      : [];
  return {
    digest: [hash(text), ...signatures].join(':'),
    changed,
    etag: response.headers.get('etag'),
  };
}
export async function schedule(db, event, env, get = fetch) {
  const daily = event.cron === '30 3 * * *';
  const lock = await db.query('select pg_try_advisory_lock(7790101) acquired');
  if (!lock.rows[0].acquired) return;
  try {
    await db.query(`update release_state set revision=revision+1,expiry_day=timezone('UTC',now())::date,changed_at=now(),attempts=0,retry_at=now()
 where expiry_day is distinct from timezone('UTC',now())::date and exists(select 1 from visa_current c join visa_version v on c.version=v.id where greatest(case when v.ends<current_date then v.ends+1 end,case when v.ends-14<=current_date then v.ends-14 end,case when v.verified+30<=current_date then v.verified+30 end)>coalesce(expiry_day,date '1970-01-01'))`);
    if (env.DISPATCH_TOKEN) {
      const claim = await db.query(
        `update release_state set attempts=attempts+1,retry_at=now()+interval '30 minutes',failure='Awaiting deployment confirmation' where revision>published and attempts<4 and retry_at<=now() returning revision`,
      );
      if (claim.rowCount) {
        const res = await get(
          'https://api.github.com/repos/Aditya9700/passport-mobility-checker/actions/workflows/release.yml/dispatches',
          {
            method: 'POST',
            redirect: 'error',
            headers: {
              Authorization: 'Bearer ' + env.DISPATCH_TOKEN,
              'User-Agent': 'PassportClarity',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({ ref: 'main' }),
            signal: AbortSignal.timeout(5000),
          },
        );
        if (!res.ok) await db.query("update release_state set failure='Dispatch failed'");
      }
    }
    await db.query(
      "update visa_run set state='failed',finished=now(),error='Interrupted' where state='running' and started<now()-interval '20 minutes'",
    );
    const queued = await db.query(
      "update visa_run set state='running',started=now() where state='queued' returning id",
    );
    if (!queued.rowCount && !daily) return;
    if (
      daily &&
      !queued.rowCount &&
      !(
        await db.query(
          "insert into daily_job(day) values(timezone('UTC',now())::date) on conflict do nothing",
        )
      ).rowCount
    )
      return;
    const id =
      queued.rows[0]?.id ||
      (await db.query("insert into visa_run(state) values('running') returning id")).rows[0].id;
    let failed = 0,
      changed = 0;
    const { rows } = await db.query(
      "select * from visa_source where enabled and kind='official' order by id limit 4",
    );
    for (const s of rows) {
      let result;
      try {
        try {
          result = await observe(s, get);
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 500));
          result = await observe(s, get);
        }
      } catch {
        failed++;
        await db.query(
          "update visa_source set checked=now(),error='Source unavailable or layout changed' where id=$1",
          [s.id],
        );
        await db.query("insert into monitor_event(source,error) values($1,'Check failed')", [s.id]);
        continue;
      }
      await atomic(db, async (client) => {
        if (result && s.digest && result.digest !== s.digest) {
          const insert = await client.query(
            `insert into visa_candidate(dest,base,evidence,kind,proposal,fingerprint) values($1,(select version from visa_current where origin='IN' and dest=$1),$2,'official',$3,$4) on conflict do nothing`,
            [
              s.dest,
              s.url,
              'Review ' +
                s.id +
                ' · changed sections: ' +
                (result.changed.join(', ') || 'general wording or layout') +
                '. No rule inferred.',
              hash(s.id + s.digest + result.digest),
            ],
          );
          changed += insert.rowCount;
        }
        await client.query('insert into monitor_event(source,prior,digest) values($1,$2,$3)', [
          s.id,
          s.digest,
          result?.digest || s.digest,
        ]);
        await client.query(
          'update visa_source set checked=now(),digest=$2,etag=$3,error=null where id=$1',
          [s.id, result?.digest || s.digest, result ? result.etag : s.etag],
        );
      });
    }
    await db.query(
      'update visa_run set state=$2,finished=now(),checked=$3,candidates=$4,error=$5 where id=$1',
      [
        id,
        failed ? 'failed' : 'complete',
        rows.length,
        changed,
        failed ? 'One or more sources failed' : null,
      ],
    );
    if (daily)
      await db.query("update daily_job set finished=now() where day=timezone('UTC',now())::date");
  } finally {
    await db.query('select pg_advisory_unlock(7790101)');
  }
}
