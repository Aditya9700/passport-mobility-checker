import { render, published, archiveEntries, privateArchive } from './public.ts';
import { Pool } from 'pg';
import { buildApi } from './api.ts';
import { admin } from './admin.ts';

const connectionString = process.env.ATLAS_PRIVATE_DATABASE_URL;
if (!connectionString && !process.env.PGHOST)
  throw new Error('Set ATLAS_PRIVATE_DATABASE_URL or PGHOST');
const pool = new Pool({ connectionString, connectionTimeoutMillis: 3000, statement_timeout: 5000 });
pool.on('error', () => console.error('Idle database connection lost'));
const app = buildApi(
  pool,
  privateArchive ? undefined : async () => new Set((await published(pool)).map((r) => r.version)),
);

for (const url of [
  '/',
  '/index.html',
  '/robots.txt',
  '/sitemap.xml',
  '/about',
  '/about/*',
  '/methodology',
  '/methodology/*',
  '/passports',
  '/passports/*',
  '/passport-rankings',
  '/passport-rankings/*',
  '/visa-requirements',
  '/visa-requirements/*',
]) {
  app.route({
    method: ['GET', 'HEAD'],
    url,
    async handler(request, reply) {
      const path = request.url.split('?')[0];
      const needsData =
        path === '/passports/india/' ||
        path.startsWith('/visa-requirements/') ||
        path === '/sitemap.xml';
      const result = render(
        path,
        needsData ? await published(pool) : [],
        true,
        await archiveEntries(pool, path),
      );
      if (result.location) reply.header('Location', result.location);
      if (request.url.includes('?')) reply.header('X-Robots-Tag', 'noindex');
      return reply.code(result.status).type(result.type).send(result.body);
    },
  });
}
if (privateArchive && process.env.ATLAS_ADMIN_HASH) {
  const editor = new Pool(
    process.env.ATLAS_EDITOR_PASSWORD
      ? {
          user: 'atlas_editor',
          password: process.env.ATLAS_EDITOR_PASSWORD,
          connectionTimeoutMillis: 3000,
          statement_timeout: 5000,
        }
      : { connectionString },
  );
  editor.on('error', () => console.error('Editor connection lost'));
  app.register(admin, {
    db: editor,
    hash: Buffer.from(process.env.ATLAS_ADMIN_HASH, 'base64').toString(),
    secure: process.env.ATLAS_LOCAL_HTTP !== 'true',
    hour: Number(process.env.ATLAS_UPDATE_HOUR ?? 2),
  });
  app.addHook('onClose', async () => editor.end());
}
app.addHook('onClose', async () => pool.end());
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => app.close());
try {
  console.log(await app.listen({ host: process.env.ATLAS_API_HOST || '127.0.0.1', port: 3001 }));
} catch (error) {
  await app.close();
  throw error;
}
