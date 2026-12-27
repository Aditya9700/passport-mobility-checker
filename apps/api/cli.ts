import { Client } from 'pg';
import { activateArchive, migrate, seedArchive } from './database.ts';

const connectionString = process.env.ATLAS_PRIVATE_DATABASE_URL;
if (!connectionString && !process.env.PGHOST)
  throw new Error('Set ATLAS_PRIVATE_DATABASE_URL or PGHOST');
const db = new Client({ connectionString });
try {
  await db.connect();
  switch (process.argv[2]) {
    case 'migrate-private':
      await migrate(db);
      if (process.env.ATLAS_EDITOR_PASSWORD) {
        for (const [name, password] of [
          ['atlas_editor', process.env.ATLAS_EDITOR_PASSWORD],
          ['atlas_monitor', process.env.ATLAS_MONITOR_PASSWORD],
        ]) {
          if (!password) throw new Error('Missing role password');
          const role = await db.query('SELECT 1 FROM pg_roles WHERE rolname=$1', [name]);
          if (!role.rowCount) {
            const sql = await db.query(
              "SELECT format('CREATE ROLE %I LOGIN PASSWORD %L',$1::text,$2::text) AS ddl",
              [name, password],
            );
            await db.query(sql.rows[0].ddl);
          }
        }
        await db.query(`GRANT SELECT, INSERT, UPDATE ON visa_route_override TO atlas_editor;
          GRANT SELECT ON country,publication,resolved_policy,visa_current,visa_version,visa_source,visa_candidate,visa_run TO atlas_editor;
          GRANT INSERT ON visa_version,visa_current,visa_candidate,visa_run TO atlas_editor;
          GRANT UPDATE ON visa_current,visa_candidate,visa_source,visa_run TO atlas_editor;
          GRANT SELECT ON country,visa_version,visa_current,visa_source,visa_candidate,visa_run TO atlas_monitor;
          GRANT INSERT ON visa_candidate,visa_run TO atlas_monitor;
          GRANT UPDATE ON visa_run TO atlas_monitor;
          GRANT UPDATE(checked,error,digest,etag) ON visa_source TO atlas_monitor;
          REVOKE SELECT ON visa_version,visa_current,visa_candidate,visa_source,visa_run FROM atlas_reader,atlas_writer`);
      }
      await db.query(`GRANT SELECT ON visa_route_override TO atlas_reader;
        GRANT INSERT ON country, dataset, policy, publication, archive_history TO atlas_writer;
        GRANT UPDATE (dataset_id) ON publication TO atlas_writer`);
      break;
    case 'prepare-archive':
      await seedArchive(db);
      console.log('Active private archive', await activateArchive(db));
      break;
    case 'migrate':
      await migrate(db);
      console.log('Migrations complete');
      break;
    case 'seed-archive':
      console.log('Private archive dataset', await seedArchive(db));
      break;
    case 'activate-archive':
      console.log('Active private archive', await activateArchive(db));
      break;
    default:
      throw new Error('Expected migrate, seed-archive or activate-archive');
  }
} finally {
  await db.end();
}
