// Runtime schemas for API keys (9b) as the API returns them.
import { z } from 'zod';

const isoDateTime = z.iso.datetime({ offset: true });

/** The scopes the Developer tab offers; `dav` keys come from Connect a calendar app (9d). */
export const API_KEY_SCOPES = ['read', 'write'] as const;
export const API_KEY_EXPIRIES = ['never', '30', '90', '365'] as const;
export type ApiKeyExpiry = (typeof API_KEY_EXPIRIES)[number];

export const ApiKeySchema = z.object({
  id: z.string(),
  name: z.string(),
  start: z.string().nullable(),
  scopes: z.array(z.enum(['read', 'write', 'dav'])),
  createdAt: isoDateTime,
  lastUsedAt: isoDateTime.nullable(),
  expiresAt: isoDateTime.nullable(),
});
export type ApiKey = z.infer<typeof ApiKeySchema>;
export const ApiKeyListSchema = z.object({ keys: z.array(ApiKeySchema) });
export const CreatedApiKeySchema = ApiKeySchema.extend({ key: z.string() });
export type CreatedApiKey = z.infer<typeof CreatedApiKeySchema>;
