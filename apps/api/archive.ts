import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { parse } from 'csv-parse/sync';

type Country = { code: string; name: string; id: string };
const assets = new URL('../web/assets/', import.meta.url);
export const countries: Country[] = JSON.parse(
  readFileSync(new URL('metadata.json', assets), 'utf8'),
);
export const csv = readFileSync(new URL('matrix.csv', assets), 'utf8').replaceAll('\r\n', '\n');
const statuses = new Map([
  ['visa free', 'free'],
  ['visa on arrival', 'arrival'],
  ['eta', 'eta'],
  ['e-visa', 'evisa'],
  ['visa required', 'required'],
  ['no admission', 'restricted'],
]);

export function parseArchive(input: string) {
  const codes = new Map(countries.map((c) => [c.name, c.code]));
  if (codes.size !== 199 || countries.length !== 199 || new Set(codes.values()).size !== 199)
    throw new Error('Expected 199 unique countries');
  function code(name: string) {
    const value = codes.get(name);
    if (!value) throw new Error('Unsupported country: ' + name);
    return value;
  }

  const [header, ...rows]: string[][] = parse(input, { bom: true, trim: true });
  if (header?.[0] !== 'Passport' || header.length !== 200 || rows.length !== 199)
    throw new Error('Invalid archive dimensions');
  const destinations = header.slice(1).map(code);
  if (new Set(destinations).size !== 199) throw new Error('Duplicate destination');
  const seen = new Set<string>();
  const policies = [];
  for (const [name, ...values] of rows) {
    const origin = code(name);
    if (seen.has(origin)) throw new Error('Duplicate passport');
    seen.add(origin);
    for (const [index, token] of values.entries()) {
      const dest = destinations[index];
      if (origin === dest) {
        if (token !== '-1') throw new Error('Invalid home marker for ' + origin);
        continue;
      }
      const days = /^[1-9]\d*$/.test(token) ? Number(token) : null;
      const status = days === null ? statuses.get(token) : 'free';
      if (!status || (days !== null && days > 2147483647))
        throw new Error(`Invalid policy for ${origin} to ${dest}`);
      policies.push({ origin, dest, status, stay_days: days });
    }
  }
  return policies;
}

export function frozenArchive() {
  const digest = createHash('sha256').update(csv).digest('hex');
  if (digest !== 'a2ce4d6e38687b1f6e938168878bb0a4ec2b5d6bd4217abde45ae4a239673b6e')
    throw new Error('Unexpected January 2025 archive revision');
  const policies = parseArchive(csv);
  const hash = createHash('sha256')
    .update(JSON.stringify(['archive-v1', 'score-v1', digest, countries]))
    .digest('hex');
  return { hash, policies };
}
