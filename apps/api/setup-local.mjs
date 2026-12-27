import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { hash } from 'bcryptjs';
const env = new URL('../../.env', import.meta.url);
const existing = readFileSync(env, 'utf8');
if (/^ATLAS_(EDITOR_PASSWORD|MONITOR_PASSWORD|ADMIN_HASH)=/m.test(existing))
  throw new Error('Editor credentials already configured');
const password = randomBytes(24).toString('hex');
const encoded = Buffer.from(await hash(password, 12)).toString('base64');
writeFileSync(new URL('../../.env.admin', import.meta.url), password + '\n', {
  flag: 'wx',
  mode: 0o600,
});
appendFileSync(
  env,
  `
ATLAS_EDITOR_PASSWORD=${randomBytes(32).toString('hex')}
ATLAS_MONITOR_PASSWORD=${randomBytes(32).toString('hex')}
ATLAS_ADMIN_HASH=${encoded}
COMPOSE_PROFILES=editor
`,
);
console.log('Local sign-in password saved to the ignored .env.admin file.');
