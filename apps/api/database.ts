import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import type { Client } from 'pg';

async function transaction<T>(db: Client, work: () => Promise<T>) {
  await db.query('BEGIN');
  try {
    await db.query("SELECT pg_advisory_xact_lock(hashtext('atlas-private-archive'))");
    const result = await work();
    await db.query('COMMIT');
    return result;
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  }
}

export function migrate(db: Client) {
  return transaction(db, async () => {
    await db.query(
      'CREATE TABLE IF NOT EXISTS schema_migration (name text PRIMARY KEY, checksum text NOT NULL)',
    );
    const directory = new URL('./migrations/', import.meta.url);
    for (const name of (await readdir(directory)).sort()) {
      if (!/^\d+_.*\.sql$/.test(name)) continue;
      const sql = (await readFile(new URL(name, directory), 'utf8')).replaceAll('\r\n', '\n');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const prior = await db.query('SELECT checksum FROM schema_migration WHERE name=$1', [name]);
      if (prior.rowCount) {
        if (prior.rows[0].checksum !== checksum) throw new Error('Modified migration ' + name);
        continue;
      }
      await db.query(sql);
      await db.query('INSERT INTO schema_migration VALUES ($1,$2)', [name, checksum]);
    }
  });
}

export async function seedArchive(db: Client) {
  const { countries, frozenArchive } = await import('./archive.ts');
  const { hash, policies } = frozenArchive();
  return transaction(db, async () => {
    const existing = await db.query('SELECT id FROM dataset WHERE input_hash=$1', [hash]);
    if (existing.rowCount) return existing.rows[0].id as string;
    await db.query(
      `INSERT INTO country (code,name,geo_id)
      SELECT code,name,nullif(id,'') FROM jsonb_to_recordset($1) AS c(code text,name text,id text)
      ON CONFLICT (code) DO NOTHING`,
      [JSON.stringify(countries)],
    );
    const result = await db.query(
      `INSERT INTO dataset (input_hash,source_url,profile,as_of,scoring_version)
      VALUES ($1,'https://github.com/ilyankou/passport-index-dataset','archive-v1','2025-01-12','score-v1')
      RETURNING id`,
      [hash],
    );
    const id: string = result.rows[0].id;
    const inserted = await db.query(
      `INSERT INTO policy (dataset_id,origin,dest,status,stay_days)
      SELECT $1,origin,dest,status,stay_days FROM jsonb_to_recordset($2)
      AS p(origin text,dest text,status text,stay_days int)`,
      [id, JSON.stringify(policies)],
    );
    if (inserted.rowCount !== 39402) throw new Error('Incomplete archive');
    return id;
  });
}

export async function activateArchive(db: Client) {
  const { frozenArchive } = await import('./archive.ts');
  const { hash } = frozenArchive();
  return transaction(db, async () => {
    const result = await db.query(
      `INSERT INTO publication (dataset_id)
       SELECT id FROM dataset WHERE input_hash=$1 AND profile='archive-v1'
       ON CONFLICT (singleton) DO UPDATE SET dataset_id=excluded.dataset_id
       RETURNING dataset_id`,
      [hash],
    );
    if (!result.rowCount) throw new Error('Run seed-archive first');
    const id = result.rows[0].dataset_id;
    await db.query('INSERT INTO archive_history VALUES ($1) ON CONFLICT DO NOTHING', [id]);
    return id;
  });
}
