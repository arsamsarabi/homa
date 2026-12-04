// API keys (9b) through Better Auth's api-key plugin: it hashes and stores them, checks expiry and
// counts each key's requests for its rate limit. Homa adds the scopes, kept in `permissions`.
import { NotFoundError, TooManyRequestsError } from '@homa/core';
import { APIError } from 'better-auth/api';
import type { Auth } from '@/auth';
import type { ApiKey, ApiKeyInput, CreatedApiKey } from './schemas';
import { parseScopes, SCOPE_RESOURCE, type Scope } from './scopes';

type PluginKey = {
  id: string;
  name: string | null;
  start: string | null;
  permissions: Record<string, string[]> | null;
  createdAt: Date | string;
  lastRequest: Date | string | null;
  expiresAt: Date | string | null;
};

const iso = (d: Date | string): string => new Date(d).toISOString();

function keyOut(k: PluginKey): ApiKey {
  return {
    id: k.id,
    name: k.name ?? '',
    start: k.start,
    scopes: parseScopes(k.permissions),
    createdAt: iso(k.createdAt),
    lastUsedAt: k.lastRequest ? iso(k.lastRequest) : null,
    expiresAt: k.expiresAt ? iso(k.expiresAt) : null,
  };
}

/** Makes a key for `userId`. The secret is in the result and nowhere else afterwards. */
export async function createKey(auth: Auth, userId: string, input: ApiKeyInput): Promise<CreatedApiKey> {
  // Without headers this is a server call, the only kind the plugin lets set permissions.
  const made = await auth.api.createApiKey({
    body: {
      userId,
      name: input.name,
      expiresIn: input.expiresInDays ? input.expiresInDays * 86_400 : null,
      permissions: { [SCOPE_RESOURCE]: [...new Set(input.scopes)] },
    },
  });
  return { ...keyOut(made as PluginKey), key: made.key };
}

/** The signed-in person's keys, newest first, without secrets. */
export async function listKeys(auth: Auth, headers: Headers): Promise<ApiKey[]> {
  const { apiKeys } = await auth.api.listApiKeys({ headers, query: { sortBy: 'createdAt', sortDirection: 'desc' } });
  return (apiKeys as PluginKey[]).map(keyOut);
}

/** Deletes one of the signed-in person's keys; someone else's, or a missing one, is not found. */
export async function revokeKey(auth: Auth, headers: Headers, id: string): Promise<void> {
  try {
    await auth.api.deleteApiKey({ headers, body: { keyId: id } });
  } catch (err) {
    if (err instanceof APIError && err.status === 'NOT_FOUND') throw new NotFoundError('API key');
    throw err;
  }
}

export type KeyCheck = { ok: true; userId: string; scopes: Scope[] } | { ok: false };

/**
 * Checks a presented key: unknown, revoked and expired keys are `ok: false`. Counts the request
 * against the key's rate limit (TooManyRequestsError past it) and records it as last used.
 */
export async function checkKey(auth: Auth, key: string): Promise<KeyCheck> {
  const res = await auth.api.verifyApiKey({ body: { key } });
  if (res.error?.code === 'RATE_LIMITED') throw new TooManyRequestsError('Too many requests with this API key');
  if (!res.valid || !res.key) return { ok: false };
  return { ok: true, userId: res.key.referenceId, scopes: parseScopes(res.key.permissions) };
}
