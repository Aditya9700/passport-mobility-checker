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
      await db.query(`GRANT INSERT ON country, dataset, policy, publication, archive_history TO atlas_writer;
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
