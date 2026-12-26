import assert from 'node:assert/strict';
export function validateHost(value) {
  const url = new URL(value);
  assert.ok(
    url.origin === value &&
      url.protocol === 'https:' &&
      !url.port &&
      /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(url.hostname) &&
      !/(?:^|\.)(localhost|invalid|example|test|local|example\.com|example\.net|example\.org)$/.test(
        url.hostname,
      ),
    'Expected a canonical HTTPS origin without path, credentials, query or port',
  );
  return value;
}
export function siteOrigin(env) {
  if (env.PUBLIC_INDEXING !== 'true' || env.RELEASE_CHANNEL !== 'production') return '';
  const origin = validateHost(env.PUBLIC_ORIGIN);
  if (env.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== env.PRODUCTION_BRANCH) return '';
  if (origin.endsWith('.pages.dev'))
    assert.equal(
      new URL(origin).hostname.split('.').length,
      3,
      'Preview aliases cannot be indexed',
    );
  return origin;
}
export function redirects(env) {
  const target = siteOrigin(env);
  assert.ok(target && !target.endsWith('.pages.dev'), 'Configure the verified custom origin first');
  const host = new URL(target).hostname;
  const sources = [
    validateHost(env.PREVIOUS_ORIGIN),
    'https://' + (host.startsWith('www.') ? host.slice(4) : 'www.' + host),
  ];
  return [...new Set(sources)].map((source) => {
    assert.notEqual(source, target, 'Redirect loop');
    return {
      redirect: {
        source_url: source + '/',
        target_url: target + '/',
        status_code: 301,
        include_subdomains: false,
        subpath_matching: true,
        preserve_path_suffix: true,
        preserve_query_string: true,
      },
    };
  });
}
if (process.argv.includes('--redirect-plan'))
  console.log(JSON.stringify(redirects(process.env), null, 2));
