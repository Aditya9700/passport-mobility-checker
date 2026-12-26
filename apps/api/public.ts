import { readFileSync } from 'node:fs';
import type { Pool } from 'pg';

export const privateArchive =
  process.env.PRIVATE_ARCHIVE === 'true' &&
  process.env.PUBLIC_INDEXING !== 'true' &&
  !process.env.PUBLIC_ORIGIN;
const brand = 'Passport Clarity';
const hub = '/passports/india/';
const prefix = '/visa-requirements/india/';
const home = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
const countries: { name: string; code: string; subregion: string }[] = JSON.parse(
  readFileSync(new URL('../web/assets/metadata.json', import.meta.url), 'utf8'),
);
import { slug } from './slug.ts';
const registry = new Map(
  countries.map(({ code, name, subregion }) => [
    code,
    {
      name,
      subregion,
      path: prefix + slug(name) + '/',
    },
  ]),
);
if (new Set([...registry.values()].map((c) => c.path)).size !== registry.size)
  throw Error('Duplicate country slug');
const directory = '/passports/';
export const profiles = new Map(
  [...registry].map(([code, country]) => [
    country.path.replace(prefix, directory),
    { code, name: country.name, subregion: country.subregion },
  ]),
);
const sorted = [...profiles].sort(([, a], [, b]) => a.name.localeCompare(b.name));
type Entry = {
  dest: string;
  status: string;
  verification?: string;
  conditions?: string;
  stay_days?: number;
  verified?: string;
  evidence?: string;
  ends?: string;
};
export async function archiveEntries(db: Pool, path: string) {
  const country = profiles.get(path);
  if (!country || !privateArchive) return [];
  const { rows } = await db.query<Entry>(
    `SELECT dest,status,verification,conditions,stay_days,verified::text,ends::text,evidence FROM resolved_policy JOIN publication USING(dataset_id) WHERE origin=$1`,
    [country.code],
  );
  if (rows.length !== countries.length - 1) throw Error('Incomplete passport coverage');
  return rows;
}
function directoryList() {
  const letters = [...new Set(sorted.map(([, c]) => c.name[0]))];
  return (
    '<nav aria-label="Jump to letter">' +
    letters.map((l) => link('#' + l, l)).join(' · ') +
    '</nav>' +
    letters
      .map(
        (l) =>
          `<h2 id="${l}">${l}</h2><ul class="columns">${sorted
            .filter(([, c]) => c.name.startsWith(l))
            .map(([url, c]) => '<li>' + link(url, c.name) + '</li>')
            .join('')}</ul>`,
      )
      .join('')
  );
}
function historical(entries: Entry[], excluded: Set<string>) {
  if (!entries.length)
    return '<p>The original snapshot is dated 12 January 2025. Archive data is private. Destinations without a published record have no public answer.</p>';
  const edits = entries.filter(
    (r) => ['manual', 'verified'].includes(r.verification || '') && !excluded.has(r.dest),
  );
  for (const edit of edits) excluded.add(edit.dest);
  const updates = edits
    .map(
      (r) =>
        '<p>' +
        escape(registry.get(r.dest)!.name) +
        ' · ' +
        escape(answers[r.status as keyof typeof answers] || 'Unknown') +
        (r.stay_days ? ' · ' + r.stay_days + ' days' : '') +
        ' ' +
        escape(r.conditions || '') +
        (r.ends ? ' · through ' + escape(r.ends) : '') +
        (r.verified ? ' · checked ' + escape(r.verified) : '') +
        (r.evidence?.startsWith('https://') ? ' ' + link(r.evidence, 'Source') : '') +
        '</p>',
    )
    .join('');
  const labels = {
    free: 'Visa-free',
    arrival: 'Visa on arrival',
    eta: 'Electronic travel authorization',
    evisa: 'e-Visa',
    required: 'Visa required',
    restricted: 'No admission',
    unknown: 'Unknown',
  };
  const groups = Object.entries(labels).map(([key, label]) => {
    const names = entries
      .filter((r) => r.status === key && !excluded.has(r.dest))
      .map((r) => registry.get(r.dest)!.name)
      .sort();
    return names.length
      ? `<h3>${label} (${names.length})</h3><ul class="columns">${names.map((name) => '<li>' + escape(name) + '</li>').join('')}</ul>`
      : '';
  });
  return (
    (updates ? '<h2>Editorial updates</h2>' + updates : '') +
    '<section><h2>12 January 2025 archive</h2><p>These historical categories may have changed. Confirm the rules with the destination authority before booking. Editorial updates are listed separately.</p>' +
    groups.join('') +
    '<p>' +
    link('/methodology/', 'Data source and category definitions') +
    '</p></section>'
  );
}
const answers = {
  free: 'Visa-free entry',
  arrival: 'Visa on arrival',
  required: 'Visa required before travel',
  evisa: 'Electronic visa required before travel',
  eta: 'Electronic travel authorization required before travel',
  restricted: 'Entry restricted',
  conditional: 'Entry depends on the conditions below',
};
type Policy = {
  version: string;
  dest: string;
  status: keyof typeof answers;
  stay_days: number | null;
  auth_type: string | null;
  conditions: string | null;
  evidence: string;
  verified: string;
  starts: string | null;
  ends: string | null;
};
export async function published(db: Pool) {
  if (
    !(await db.query('SELECT 1 FROM publication JOIN archive_history USING(dataset_id)')).rowCount
  )
    throw Error('No active publication');
  const { rows } = await db.query<Policy>(
    `SELECT version,dest,status,stay_days,auth_type,conditions,evidence,verified::text,starts::text,ends::text
 FROM publication p JOIN resolved_policy r ON r.dataset_id=p.dataset_id
 WHERE origin='IN' AND verification='verified' AND NOT expired AND NOT review_due
 AND verified <= timezone('UTC',now())::date AND version::text=ANY($1::text[])`,
    [(process.env.PUBLIC_VERSIONS || '').split(',')],
  );
  return rows.filter(
    (r) =>
      r.conditions?.trim() &&
      Object.hasOwn(answers, r.status) &&
      URL.canParse(r.evidence) &&
      r.evidence.startsWith('https://') &&
      !new URL(r.evidence).username &&
      !new URL(r.evidence).password,
  );
}
function escape(s: string) {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
function link(path: string, name: string) {
  return `<a href="${escape(path)}">${escape(name)}</a>`;
}
function production() {
  const value = process.env.PUBLIC_ORIGIN || '';
  if (
    process.env.PUBLIC_INDEXING !== 'true' ||
    !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(value) ||
    /\.(localhost|test|example|invalid|local)$|\/\/example\.(org|com|net)$/.test(value)
  )
    return '';
  return new URL(value).origin;
}
export const staticPaths = [
  '/',
  directory,
  ...profiles.keys(),
  '/about/',
  '/methodology/',
  '/robots.txt',
  '/sitemap.xml',
];
export function render(path: string, rows: Policy[] = [], api = false, entries: Entry[] = []) {
  const origin = api ? production() : '';
  const details = rows
    .flatMap((r) => {
      const country = registry.get(r.dest);
      if (
        !country ||
        r.dest === 'IN' ||
        !Object.hasOwn(answers, r.status) ||
        !r.conditions?.trim() ||
        !URL.canParse(r.evidence) ||
        !r.evidence.startsWith('https://') ||
        new URL(r.evidence).username ||
        new URL(r.evidence).password
      )
        return [];
      return [{ ...country, ...r }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const routes = [
    '/',
    directory,
    '/about/',
    '/methodology/',
    ...profiles.keys(),
    ...details.map((d) => d.path),
  ];
  const response = (body: string, type = 'text/html', status = 200, location = '') => ({
    body,
    type: type + '; charset=utf-8',
    status,
    location,
  });
  if (path === '/robots.txt')
    return response(
      'User-agent: *\nAllow: /\n' + (origin ? 'Sitemap: ' + origin + '/sitemap.xml\n' : ''),
      'text/plain',
    );
  if (path === '/sitemap.xml')
    return response(
      `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${origin ? routes.map((p) => '<url><loc>' + origin + p + '</loc></url>').join('') : ''}</urlset>`,
      'application/xml',
    );
  const clean = path.replace(/\/index\.html$/, '/').replace(/\/?$/, '/');
  if (clean !== path && routes.includes(clean)) return response('', 'text/plain', 308, clean);
  if (path === '/passport-rankings/' || path === '/passport-rankings')
    return response('', 'text/plain', 308, '/#rankings');
  const nav =
    link('/', 'Explorer') +
    ' · ' +
    link(directory, 'All passports') +
    ' · ' +
    link(hub, 'Indian passport') +
    ' · ' +
    link('/methodology/', 'Methodology') +
    ' · ' +
    link('/about/', 'About');
  const indexed = origin && routes.includes(path);
  function head(title: string, description: string, schema: object) {
    return `<title>${escape(title)}</title><meta name="description" content="${escape(description)}">${indexed ? '<meta property="og:url" content="' + origin + path + '">' : ''}<meta property="og:site_name" content="${brand}"><meta property="og:title" content="${escape(title)}"><meta property="og:description" content="${escape(description)}">${indexed ? '<link rel="canonical" href="' + origin + path + '">' : '<meta name="robots" content="noindex">'}<script type="application/ld+json">${JSON.stringify(schema).replaceAll('<', '\\u003c')}</script>`;
  }
  if (path === '/')
    return response(
      home
        .replace(
          '<html lang="en">',
          api ? '<html lang="en" data-api>' : '<html lang="en" data-api data-preview>',
        )
        .replace(
          /<title>[\s\S]*?<link rel="stylesheet"/,
          head(
            brand + ' | Visa Requirements by Passport',
            'Choose a passport to check available entry information. Check verified coverage for Indian travellers.',
            {
              '@context': 'https://schema.org',
              '@type': 'WebSite',
              name: brand,
              ...(origin ? { url: origin + '/' } : {}),
            },
          ) + '<link rel="stylesheet"',
        )
        .replace('<!-- guides -->', () => nav),
    );
  const detail = details.find((d) => d.path === path);
  let heading = '',
    description = '',
    body = '',
    status = 200;
  const passport = profiles.get(path);
  if (path === directory) {
    heading = 'Visa Requirements by Passport';
    description =
      'Browse all ' +
      profiles.size +
      ' passports by country. Find verified destination guides where available.';
    body = directoryList();
  } else if (passport) {
    if (path === hub) {
      heading = 'Indian Passport Visa Requirements';
      description =
        'Check visa information for Indian passport holders and review separately dated short-visit guides where available.';
      body = entries.length
        ? ''
        : `<p>${details.length} verified destination${details.length === 1 ? '' : 's'} currently listed. This is partial coverage. Missing destinations have no confirmed answer here.</p>`;
      for (const [key, label] of Object.entries(answers)) {
        const group = details.filter((d) => d.status === key);
        if (group.length)
          body += `<h2>${label}</h2><ul>${group.map((d) => '<li>' + link(d.path, d.name) + ' · checked ' + escape(d.verified) + '</li>').join('')}</ul>`;
      }
    } else {
      heading = passport.name + ' Passport Visa Requirements';
      description =
        'Explore visa requirements and destination categories for passport holders from ' +
        passport.name +
        '. Confirm current requirements with the destination authority.';
    }
    const related = sorted
      .filter(([, c]) => c.code !== passport.code && c.subregion === passport.subregion)
      .slice(0, 4);
    body =
      '<p>' +
      link('/?passport=' + passport.code, 'Explore ' + passport.name + ' on the interactive map') +
      '</p>' +
      body +
      historical(entries, new Set(path === hub ? details.map((d) => d.dest) : [])) +
      (related.length
        ? '<h2>Nearby passports</h2>' + related.map(([url, c]) => link(url, c.name)).join(' · ')
        : '');
  } else if (detail) {
    const d = detail;
    heading = d.name + ' Visa Requirements for Indian Passport Holders';
    description =
      answers[d.status] +
      ' for a short tourist visit to ' +
      d.name +
      ' with an ordinary Indian passport.';
    body = `<h2>Conditions</h2><p>${escape(d.conditions || '')}</p>${d.auth_type ? '<p>Authorization · ' + escape(d.auth_type) + '</p>' : ''}<p>${d.stay_days ? 'Stay limit · ' + d.stay_days + ' days' : 'Confirm the stay limit with the issuing authority.'}</p><p>${link(d.evidence, 'Check the official or authorized guidance')} · verified ${escape(d.verified)}${d.starts ? ' · effective ' + escape(d.starts) : ''}${d.ends ? ' · through ' + escape(d.ends) : ''}</p><h2>Related guidance</h2>${[
      link(hub, 'Indian passport requirements'),
      ...details
        .filter((x) => x !== d)
        .slice(0, 3)
        .map((x) => link(x.path, x.name)),
    ].join(' · ')}`;
  } else if (path === '/methodology/') {
    heading = 'How we check visa rules and score passports';
    description =
      'Learn how Passport Clarity separates current evidence from historical visa data and calculates mobility scores.';
    body = `<h2>Evidence and updates</h2><p>The original snapshot comes from the ${link('https://github.com/ilyankou/passport-index-dataset', '12 January 2025 passport dataset')}. Manual edits may lack supporting evidence. Unknown means we cannot determine the rule. Neither the archive nor an unverified edit qualifies for a destination guide.</p><p>Guides require editorial approval for ordinary Indian passports, dated official or authorized evidence and current conditions. We withdraw them when superseded, 30 days after verification or within 14 days of expiry, whichever comes first. An alert alone never changes a rule.</p><h2>What counts toward a score?</h2><p>One point per destination for visa-free entry, a visa obtained on arrival or electronic travel authorization before departure. An e-Visa is a visa applied for online and earns no point. Other advance visas, conditional access, restricted entry and extra visas earn none. We exclude the issuing country and give equal scores the same rank.</p><p>${link('/#rankings', 'Explorer rankings')} mix historical data with India updates. They are unsuitable for a current global comparison.</p>`;
  } else if (path === '/about/') {
    heading = 'About ' + brand;
    description =
      'Passport Clarity is an independent guide to passport mobility. Find out what to check before travel and how to report an error.';
    body = `<p>Start with the ${link(hub, 'India guide')} for short tourist trips. Work, study, transit, residence and other passports can have different rules. Confirm eligibility with the destination authority before booking.</p><h2>Report an error</h2><p>${link('https://github.com/Aditya9700/passport-mobility-checker/issues', 'Open a public issue')} with the passport country, destination, date and official source. Leave out personal details and document numbers.</p>`;
  } else {
    status = 404;
    heading = 'Page unavailable';
    description = 'We have no published guide at this address.';
  }
  const crumbs = [
    ['/', brand],
    ...(passport || detail ? [[directory, 'All passports']] : []),
    ...(detail ? [[hub, 'Indian passport']] : []),
    [path, heading],
  ];
  const schema = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map(([url, name], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      ...(i < crumbs.length - 1 ? { item: origin + url } : {}),
    })),
  };
  return response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${head(path === '/about/' ? heading : heading + ' | ' + brand, description, schema)}<style>.columns{columns:14rem;column-gap:2rem;padding-left:1.25rem}.columns li{break-inside:avoid;padding:.15rem 0}section{border-top:1px solid #b1cdcb;margin-top:2rem}h3{color:#066862;margin-top:2rem}body{background:#edf4f4;color:#143739;font:1.1rem/1.65 system-ui;max-width:44rem;margin:auto;padding:5vh 6vw;overflow-wrap:anywhere}a{color:#066862;text-underline-offset:.2em}h1,h2{line-height:1.14;letter-spacing:-.035em}h1{font-size:clamp(2rem,6vw,3.6rem)}h2{margin-top:2rem;font-size:1.4rem}nav,footer{font-size:.96rem}footer{border-top:1px solid #b1cdcb;padding-top:1.5rem;margin-top:3rem}</style></head><body><nav aria-label="Breadcrumb">${crumbs
      .slice(0, -1)
      .map(([u, n]) => link(u, n))
      .join(
        ' / ',
      )} / ${escape(heading)}</nav><main><h1>${escape(heading)}</h1><p>${escape(description)}</p>${body}</main><footer>${nav}</footer></body></html>`,
    'text/html',
    status,
  );
}
