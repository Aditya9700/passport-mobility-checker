import { Type } from '@sinclair/typebox';
export const routeChange = Type.Object(
  {
    visa: Type.String({ pattern: '^(us|schengen|uk)$' }),
    dest: Type.String({ pattern: '^[A-Z]{2,3}$' }),
    revision: Type.Integer({ minimum: 0, maximum: 2147483646 }),
    rule: Type.Union([
      Type.Null(),
      Type.Object(
        {
          status: Type.String({
            pattern: '^(held|free|arrival|evisa|eta|transit|conditional|required)$',
          }),
          stay: Type.String({ pattern: '\\S', maxLength: 120 }),
          conditions: Type.String({ maxLength: 1500 }),
          source: Type.Union([
            Type.Null(),
            Type.String({ format: 'uri', pattern: '^https://', maxLength: 2048 }),
          ]),
        },
        { additionalProperties: false },
      ),
    ]),
  },
  { additionalProperties: false },
);
