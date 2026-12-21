import assert from 'node:assert/strict';
import { readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const require = createRequire(import.meta.url);
const d3 = require('../apps/web/assets/d3.min.js');
const syntax = spawnSync(
  process.execPath,
  ['--check', fileURLToPath(new URL('apps/web/app.js', root))],
  { stdio: 'inherit' },
);
assert.equal(syntax.status, 0, 'Frontend JavaScript must parse');
const html = await readFile(new URL('apps/web/index.html', root), 'utf8');
for (const match of html.matchAll(/(?:src|href)="([^"#][^"]*)"/g)) {
  const path = match[1];
  if (/^(https?:|data:)/.test(path)) continue;
  await access(new URL('apps/web/' + path, root));
}
const patches = JSON.parse(await readFile(new URL('apps/web/assets/india-boundary.json', root)));
const locations = [
  [73.47, 34.37],
  [74.3, 35.92],
  [75.63, 35.3],
  [79, 35],
  [76.2, 36],
  [77.21, 28.61],
  [92.734, 11.668],
  [72.636, 10.563],
];
for (const patch of Object.values(patches)) {
  for (const point of locations) {
    assert(d3.geoContains(patch.India, point), `India geometry is missing ${point}`);
    for (const neighbor of ['China', 'Pakistan']) {
      assert(!d3.geoContains(patch[neighbor], point), `Overlapping geometry at ${point}`);
    }
  }
}
const metadata = JSON.parse(await readFile(new URL('apps/web/assets/metadata.json', root)));
assert.equal(metadata.length, 199);
const covers = JSON.parse(await readFile(new URL('apps/web/assets/passport-credits.json', root)));
for (const { code } of metadata) {
  const cover = covers[code];
  assert(cover?.source && cover.author && cover.license, 'Missing cover credit for ' + code);
  assert.equal(cover.file.split('.')[0], code);
  await access(new URL('apps/web/assets/passports/' + cover.file, root));
  await access(new URL('apps/web/assets/flags/' + code.toLowerCase() + '.svg', root));
}
const rows = d3.csvParse(await readFile(new URL('apps/web/assets/matrix.csv', root), 'utf8'));
assert.equal(rows.length, 199);
assert.equal(new Set(rows.map((row) => row.Passport)).size, 199);
for (const row of rows) {
  for (const country of metadata)
    assert(country.name in row, `Missing destination: ${country.name}`);
}
console.log('Passed: source syntax, local assets, 199-passport matrix and boundary selection.');
