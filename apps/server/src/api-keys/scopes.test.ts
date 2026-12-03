import { describe, expect, test } from 'bun:test';
import { keyAccess, parseScopes } from './scopes';

describe('API key scopes (9b)', () => {
  test('read allows only GET and HEAD', () => {
    expect(keyAccess(['read'], 'GET', '/api/events/1')).toBe('ok');
    expect(keyAccess(['read'], 'HEAD', '/api/events/1')).toBe('ok');
    for (const m of ['POST', 'PATCH', 'PUT', 'DELETE'])
      expect(keyAccess(['read'], m, '/api/events/1')).toBe('forbidden');
  });

  test('read may also POST the queries that only read', () => {
    expect(keyAccess(['read'], 'POST', '/api/availability')).toBe('ok');
    expect(keyAccess(['read'], 'POST', '/api/plan/preview')).toBe('ok');
    expect(keyAccess(['read'], 'POST', '/api/plan/confirm')).toBe('forbidden');
  });

  test('write allows every method', () => {
    for (const m of ['GET', 'POST', 'PATCH', 'PUT', 'DELETE']) expect(keyAccess(['write'], m, '/api/tasks')).toBe('ok');
  });

  test('a dav-only key or no scopes gets nothing on /api', () => {
    expect(keyAccess(['dav'], 'GET', '/api/events')).toBe('forbidden');
    expect(keyAccess([], 'GET', '/api/events')).toBe('forbidden');
  });

  test('account, admin and key management routes are off limits for any key', () => {
    for (const path of [
      '/api/auth/get-session',
      '/api/auth/passkey/list-user-passkeys',
      '/api/auth/list-sessions',
      '/api/admin/instance',
      '/api/api-keys',
      '/api/api-keys/abc',
    ]) {
      expect(keyAccess(['read', 'write'], 'GET', path)).toBe('forbidden');
      expect(keyAccess(['read', 'write'], 'POST', path)).toBe('forbidden');
    }
    // Similar names are not caught by the prefixes.
    expect(keyAccess(['read'], 'GET', '/api/authors')).toBe('ok');
  });

  test('scopes parse from the stored permissions and drop anything unknown', () => {
    expect(parseScopes({ homa: ['read', 'write', 'root'] })).toEqual(['read', 'write']);
    expect(parseScopes(null)).toEqual([]);
    expect(parseScopes({ other: ['write'] })).toEqual([]);
  });
});
