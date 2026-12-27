import test from 'node:test';
import assert from 'node:assert/strict';
import { handle } from './worker.mjs';
import { authorize } from './private.mjs';
import { observe } from './schedule.mjs';
import { generateKeyPair, SignJWT, jwtVerify } from 'jose';
import { validEdit } from '../apps/api/validate.ts';
const env = {
  EDITOR_HOST: 'edit.example.org',
  ACCESS_ISSUER: 'https://team.cloudflareaccess.com',
  ACCESS_AUD: 'private',
  EDITORS: 'editor@example.org',
};
test('Access signature, audience, origin and host', async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  for (const aud of ['wrong', 'private']) {
    const token = await new SignJWT({ email: env.EDITORS })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(env.ACCESS_ISSUER)
      .setSubject('sub')
      .setAudience(aud)
      .setExpirationTime('1m')
      .sign(privateKey);
    const headers = { 'Cf-Access-Jwt-Assertion': token };
    const verify = (t, _, opts) => jwtVerify(t, publicKey, opts);
    assert.equal(
      await authorize(new Request('https://edit.example.org/admin', { headers }), env, verify),
      aud === 'private' ? env.EDITORS : undefined,
    );
    assert.equal(
      await authorize(
        new Request('https://edit.example.org/admin', { method: 'POST', headers }),
        env,
        verify,
      ),
      undefined,
    );
    assert.equal(
      await authorize(new Request('https://x.workers.dev/admin', { headers }), env, verify),
      undefined,
    );
  }
  assert.equal((await handle(new Request('https://edit.example.org/admin'), env)).status, 403);
  assert.equal(validEdit({ status: 'free' }), false);
});
test('real 404, restricted origins and unavailable DB', async () => {
  const get = (p, headers) =>
    handle(new Request('https://test' + p, { headers }), { SITE: 'https://example.org' });
  assert.equal((await get('/admin')).status, 404);
  assert.equal((await get('/api/visa/india/nope')).status, 404);
  assert.equal((await get('/health', { Origin: 'https://other.example' })).status, 403);
  const r = await get('/api/visa/india/japan');
  assert.equal(r.status, 503);
  assert.ok(r.headers.get('Retry-After'));
});
test('monitor ignores markup and blocks redirects and arbitrary URLs', async () => {
  const source = { id: 'jp-visa', url: 'https://www.in.emb-japan.go.jp/itpr_en/Visa.html' };
  const ok = await observe(source, async (_, opts) => {
    assert.equal(opts.redirect, 'error');
    return new Response('visa '.repeat(120));
  });
  assert.equal(
    await observe({ ...source, ...ok }, async () => new Response(null, { status: 304 })),
    null,
  );
  await assert.rejects(() => observe(source, async () => new Response('blocked')));
  await assert.rejects(() => observe({ ...source, url: 'http://localhost/' }));
});

import { siteOrigin, redirects } from './domain.mjs';
test('custom origin, branch isolation and exact-host redirect plan', () => {
  const env = {
    RELEASE_CHANNEL: 'production',
    PUBLIC_INDEXING: 'true',
    PUBLIC_ORIGIN: 'https://passportclarity.com',
    PREVIOUS_ORIGIN: 'https://passport-clarity-preview.pages.dev',
  };
  assert.equal(siteOrigin(env), env.PUBLIC_ORIGIN);
  assert.equal(siteOrigin({ ...env, CF_PAGES_BRANCH: 'preview' }), '');
  assert.equal(siteOrigin({ ...env, RELEASE_CHANNEL: 'staging' }), '');
  for (const bad of [
    'http://localhost',
    'https://bad.test',
    'https://bad.example.com',
    'https://preview.site.pages.dev',
    'https://user@domain.com',
    'https://site.com/path',
  ])
    assert.throws(() => siteOrigin({ ...env, PUBLIC_ORIGIN: bad }));
  const rules = redirects(env);
  assert.equal(rules.length, 2);
  for (const { redirect: r } of rules) {
    assert.equal(r.include_subdomains, false);
    assert.ok(r.preserve_path_suffix && r.preserve_query_string);
    assert.equal(r.status_code, 301);
  }
});
