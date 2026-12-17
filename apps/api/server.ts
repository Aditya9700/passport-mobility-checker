import { Pool } from 'pg';
import { buildApi } from './api.ts';

const connectionString = process.env.ATLAS_PRIVATE_DATABASE_URL;
if (!connectionString && !process.env.PGHOST)
  throw new Error('Set ATLAS_PRIVATE_DATABASE_URL or PGHOST');
const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
pool.on('error', () => console.error('Idle database connection lost'));
const app = buildApi(pool);
app.addHook('onClose', async () => pool.end());
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close());
try {
  console.log(await app.listen({ host: process.env.ATLAS_API_HOST || '127.0.0.1', port: 3001 }));
} catch (error) {
  await app.close();
  throw error;
}
