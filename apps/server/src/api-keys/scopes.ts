// What an API key may reach (9b, decision 4). `read` is every GET (and the two POST queries below),
// `write` every method, and `dav`
// only /dav. No key ever reaches sign-in, sessions, passkeys or 2FA (all under /api/auth), the
// admin routes or the key management routes: those stay behind a signed-in session.

export const SCOPES = ['read', 'write', 'dav'] as const;
export type Scope = (typeof SCOPES)[number];

/** The `permissions` resource Homa keeps its scopes under in the api-key plugin. */
export const SCOPE_RESOURCE = 'homa';

/** POSTs that only read: queries whose input is too big for a URL. A `read` key may call them. */
const READ_ONLY_POSTS = ['/api/availability', '/api/plan/preview'];

const BLOCKED_PREFIXES = ['/api/auth', '/api/admin', '/api/api-keys', '/api/billing'];

/** Paths under /api that no key may call, whatever its scopes. */
export function blockedForKeys(path: string): boolean {
  return BLOCKED_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/** Whether a key with `scopes` may make this /api request. */
export function keyAccess(scopes: readonly Scope[], method: string, path: string): 'ok' | 'forbidden' {
  if (blockedForKeys(path)) return 'forbidden';
  if (scopes.includes('write')) return 'ok';
  const reads = method === 'GET' || method === 'HEAD' || (method === 'POST' && READ_ONLY_POSTS.includes(path));
  if (scopes.includes('read') && reads) return 'ok';
  return 'forbidden';
}

/** The scopes in a key's stored permissions; anything Homa doesn't know is dropped. */
export function parseScopes(permissions: Record<string, string[]> | null | undefined): Scope[] {
  const listed = permissions?.[SCOPE_RESOURCE] ?? [];
  return SCOPES.filter((s) => listed.includes(s));
}
