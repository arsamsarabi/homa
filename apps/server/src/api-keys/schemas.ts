// Request and response schemas for API keys (9b).
import { z } from '@hono/zod-openapi';
import { SCOPES } from './scopes';

export const ScopeName = z.enum(SCOPES).openapi({
  description: '`read`: every GET. `write`: every method. `dav`: only /dav (calendar apps).',
});

export const ApiKeyInput = z
  .object({
    name: z.string().trim().min(1).max(64),
    scopes: z.array(ScopeName).min(1).max(3),
    expiresInDays: z
      .union([z.literal(30), z.literal(90), z.literal(365)])
      .nullable()
      .openapi({ description: 'null: never expires' }),
  })
  .openapi('ApiKeyInput');
export type ApiKeyInput = z.infer<typeof ApiKeyInput>;

export const ApiKey = z
  .object({
    id: z.string(),
    name: z.string(),
    start: z.string().nullable().openapi({ description: 'The first characters of the key, to tell keys apart' }),
    scopes: z.array(ScopeName),
    createdAt: z.iso.datetime(),
    lastUsedAt: z.iso.datetime().nullable(),
    expiresAt: z.iso.datetime().nullable(),
  })
  .openapi('ApiKey');
export type ApiKey = z.infer<typeof ApiKey>;

export const CreatedApiKey = ApiKey.extend({
  key: z.string().openapi({ description: 'The secret. Shown only this once.' }),
}).openapi('CreatedApiKey');
export type CreatedApiKey = z.infer<typeof CreatedApiKey>;

export const ApiKeyList = z.object({ keys: z.array(ApiKey) }).openapi('ApiKeyList');
