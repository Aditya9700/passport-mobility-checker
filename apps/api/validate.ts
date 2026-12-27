import { FormatRegistry } from '@sinclair/typebox';
import { Value } from '@sinclair/typebox/value';
import { edit } from './editor.ts';
import { routeChange } from './route.ts';
FormatRegistry.Set('uuid', (s) => /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s));
FormatRegistry.Set(
  'date',
  (s) =>
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    Number.isFinite(Date.parse(s)) &&
    new Date(s).toISOString().startsWith(s),
);
FormatRegistry.Set(
  'uri',
  (s) =>
    URL.canParse(s) &&
    new URL(s).protocol === 'https:' &&
    !new URL(s).username &&
    !new URL(s).password,
);
export const validEdit = (body: unknown) => Value.Check(edit, body);
export const validRoute = (body: unknown) => Value.Check(routeChange, body);
