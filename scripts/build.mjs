import { snapshot } from './snapshot.mjs';
import { render, staticPaths } from '../apps/api/public.ts';
import { writeFile } from 'node:fs/promises';
import { cp, mkdir, rm } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = fileURLToPath(new URL('../apps/web/', import.meta.url));
const output = fileURLToPath(new URL('../dist/', import.meta.url));
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp(source, output, { recursive: true });
for (const path of staticPaths) {
  if (path.endsWith('/')) await mkdir(output + path, { recursive: true });
  await writeFile(
    output + path + (path.endsWith('/') ? 'index.html' : ''),
    render(path, [], false, snapshot(path)).body,
  );
}
console.log('Frontend copied to dist/.');
