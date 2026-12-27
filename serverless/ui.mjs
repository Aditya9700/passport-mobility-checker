import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
const dir = new URL('private-ui/', import.meta.url);
await mkdir(dir, { recursive: true });
for (const f of ['style.css', 'visa-rules.js'])
  await cp(new URL('../apps/web/' + f, import.meta.url), new URL(f, dir));
await cp(new URL('../apps/api/admin/', import.meta.url), new URL('admin/', dir), {
  recursive: true,
});
const file = new URL('admin/admin.html', dir);
await writeFile(
  file,
  (await readFile(file, 'utf8')).replace('<html lang="en">', '<html lang="en" data-access>'),
);
