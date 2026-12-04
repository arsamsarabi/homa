import { describe, expect, test } from 'bun:test';
import type { Db } from '@homa/db';
import type { Auth } from '@/auth';
import { createApp } from './app';

const app = createApp();

describe('api', () => {
  test('GET /api/health answers ok', async () => {
    const res = await app.request('/api/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });

  test('GET /api/openapi.json describes the health route', async () => {
    const res = await app.request('/api/openapi.json');
    expect(res.status).toBe(200);
    const doc = (await res.json()) as { paths: Record<string, unknown> };
    expect(Object.keys(doc.paths)).toContain('/health');
  });

  test('the OpenAPI document names the Bearer key scheme, and /api/docs is public (9b)', async () => {
    const doc = (await (await app.request('/api/openapi.json')).json()) as {
      components: { securitySchemes: Record<string, { type: string; scheme: string }> };
      security: unknown[];
    };
    expect(doc.components.securitySchemes.bearerAuth).toMatchObject({ type: 'http', scheme: 'bearer' });
    expect(doc.security).toEqual([{ bearerAuth: [] }]);
    const docs = await app.request('/api/docs');
    expect(docs.status).toBe(200);
    const html = await docs.text();
    expect(html).toContain('/api/openapi.json');
    // Scalar from this server, not a CDN, under a CSP that allows only it and the nonced init script.
    const src = html.match(/<script src="([^"]+)"/)?.[1];
    expect(src).toBe('/api/docs/scalar.js');
    expect(html).not.toContain('cdn.jsdelivr.net');
    const csp = docs.headers.get('content-security-policy') ?? '';
    const nonce = html.match(/<script type="text\/javascript" nonce="([^"]+)"/)?.[1];
    expect(nonce).toBeString();
    expect(csp).toContain(`script-src 'self' 'nonce-${nonce}'`);
    expect(csp).not.toContain('unsafe-eval');
    const again = await app.request('/api/docs');
    expect(again.headers.get('content-security-policy')).not.toBe(csp);
    const script = await app.request(String(src));
    expect(script.status).toBe(200);
    expect(script.headers.get('content-type')).toContain('javascript');
    expect(await script.text()).toContain('createApiReference');
  });

  test('unknown /api paths are JSON 404s', async () => {
    const res = await app.request('/api/nope');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Not found' });
  });
});

describe('serving the web app', async () => {
  const { mkdtemp, mkdir, writeFile } = await import('node:fs/promises');
  const { relative } = await import('node:path');
  const dir = await mkdtemp(`${process.cwd()}/.web-test-`);
  await mkdir(`${dir}/assets`);
  await writeFile(`${dir}/index.html`, '<p>spa</p>');
  await writeFile(`${dir}/assets/app-1234.js`, 'x');
  const web = createApp(undefined, relative(process.cwd(), dir));
  const { rm } = await import('node:fs/promises');
  const { afterAll } = await import('bun:test');
  afterAll(() => rm(dir, { recursive: true }));

  test('client routes fall back to index.html', async () => {
    const res = await web.request('/onboarding');
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('<p>spa</p>');
    expect(res.headers.get('cache-control')).toBe('no-cache');
  });

  test('fingerprinted assets are cached for good', async () => {
    const res = await web.request('/assets/app-1234.js');
    expect(res.headers.get('cache-control')).toContain('immutable');
  });

  test('the API still wins over the fallback', async () => {
    expect((await web.request('/api/nope')).status).toBe(404);
  });
});

describe('hardening (phase 10)', () => {
  test('every answer forbids framing and MIME sniffing', async () => {
    const res = await app.request('/api/health');
    expect(res.headers.get('x-frame-options')).toBe('DENY');
    expect(res.headers.get('x-content-type-options')).toBe('nosniff');
    expect(res.headers.get('strict-transport-security')).toBeNull();
  });

  test("Better Auth sees Homa's client address, never one the client sent", async () => {
    const seen: (string | null)[] = [];
    const auth = {
      handler: async (req: Request): Promise<Response> => {
        seen.push(req.headers.get('x-homa-client-ip'));
        return new Response('{}');
      },
    } as unknown as Auth;
    const withAuth = createApp({ db: {} as Db, auth });
    await withAuth.request('/api/auth/sign-in/email', {
      method: 'POST',
      headers: { 'x-homa-client-ip': '6.6.6.6', 'x-forwarded-for': '7.7.7.7' },
    });
    expect(seen).toEqual(['local']);
  });
});
