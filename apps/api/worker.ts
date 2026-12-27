import { Client } from 'pg';
import { setTimeout as delay } from 'node:timers/promises';
import { runUpdates } from './updates.ts';
const scheduled = process.argv.includes('--schedule');
const hour = Number(process.env.ATLAS_UPDATE_HOUR ?? 2);
if (!Number.isInteger(hour) || hour < 0 || hour > 23) throw new Error('Invalid UTC hour');
if (process.argv.slice(2).some((arg) => !['--schedule', '--passport=IN'].includes(arg)))
  throw new Error('Only --passport=IN is supported');
const db = new Client({ connectionString: process.env.ATLAS_PRIVATE_DATABASE_URL });
await db.connect();
try {
  do {
    const state = await runUpdates(db, undefined, scheduled ? hour : undefined);
    if (state !== 'idle') console.log(new Date().toISOString(), state);
    if (!scheduled && state !== 'success') process.exitCode = 1;
    if (scheduled) await delay(15000);
  } while (scheduled);
} finally {
  await db.end();
}
