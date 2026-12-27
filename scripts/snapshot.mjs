import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { profiles } from '../apps/api/public.ts';
const require = createRequire(import.meta.url);
const { csvParse } = require('../apps/web/assets/d3.min.js');
const rows = csvParse(
  readFileSync(new URL('../apps/web/assets/matrix.csv', import.meta.url), 'utf8'),
);
const matrix = new Map(rows.map((row) => [row.Passport, row]));
const statuses = {
  'visa free': 'free',
  'visa on arrival': 'arrival',
  eta: 'eta',
  'e-visa': 'evisa',
  'visa required': 'required',
  'no admission': 'restricted',
};
export function snapshot(path) {
  const country = profiles.get(path);
  if (!country) return [];
  const row = matrix.get(country.name);
  return [...profiles.values()]
    .filter((c) => c.code !== country.code)
    .map((c) => {
      const value = row[c.name];
      const status = Number(value) > 0 ? 'free' : statuses[value];
      if (!status) throw Error('Unknown archive category for ' + country.code + ' to ' + c.code);
      return { dest: c.code, status, stay_days: Number(value) > 0 ? Number(value) : null };
    });
}
