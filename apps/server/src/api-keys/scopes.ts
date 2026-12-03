// What an API key may reach (9b, decision 4). `read` is every GET, `write` every method, and `dav`
// only /dav. No key ever reaches sign-in, sessions, passkeys or 2FA (all under /api/auth), the
// admin routes or the key management routes: those stay behind a signed-in session.

export const SCOPES = ['read', 'write', 'dav'] as const;
export type Scope = (typeof SCOPES)[number];

/** The `permissions` resource Homa keeps its scopes under in the api-key plugin. */
export const SCOPE_RESOURCE = 'homa';

const BLOCKED_PREFIXES = ['/api/auth', '/api/admin', '/api/api-keys'];

/** Paths under /api that no key may call, whatever its scopes. */
export function blockedForKeys(path: string): boolean {
  return BLOCKED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Whether a key with `scopes` may make this /api request. */
export function keyAccess(scopes: readonly Scope[], method: string, path: string): 'ok' | 'forbidden' {
  if (blockedForKeys(path)) return 'forbidden';
  if (scopes.includes('write')) return 'ok';
  if (scopes.includes('read') && (method === 'GET' || method === 'HEAD')) return 'ok';
  return 'forbidden';
}

/** The scopes in a key's stored permissions; anything Homa doesn't know is dropped. */
export function parseScopes(permissions: Record<string, string[]> | null | undefined): Scope[] {
  const listed = permissions?.[SCOPE_RESOURCE] ?? [];
  return SCOPES.filter((s) => listed.includes(s));
}
