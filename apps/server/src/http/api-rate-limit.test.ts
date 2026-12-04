import { expect, test } from 'bun:test';
import { Hono } from 'hono';
import { apiRateLimit } from './api-rate-limit';

test('each address gets its own budget; past it, 429 with Retry-After', async () => {
  const app = new Hono();
  app.use('/api/*', apiRateLimit(2, true));
  app.get('/api/x', (c) => c.text('ok'));
  const from = (ip: string) => app.request('/api/x', { headers: { 'x-forwarded-for': ip } });
  expect((await from('10.0.0.1')).status).toBe(200);
  expect((await from('10.0.0.1')).status).toBe(200);
  const third = await from('10.0.0.1');
  expect(third.status).toBe(429);
  expect(third.headers.get('retry-after')).toBe('60');
  expect((await from('10.0.0.2')).status).toBe(200);
});

test('requests from inside the process (no address) are not counted', async () => {
  const app = new Hono();
  app.use('/api/*', apiRateLimit(1));
  app.get('/api/x', (c) => c.text('ok'));
  for (let i = 0; i < 3; i++) expect((await app.request('/api/x')).status).toBe(200);
});
