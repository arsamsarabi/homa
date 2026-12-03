// The MCP server at /mcp (9b) through the official SDK client, on a throwaway database: key auth,
// the tool list, reads, and write tools refused for a read key.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { createKey } from '@/api-keys';
import { createEvent } from '@/calendar/events-service';
import { createApp } from '@/http';
import { freshDb, testAuth, testDatabaseUrl } from '@/testing';

const ORIGIN = 'http://localhost:3000';
type ToolResult = { isError?: boolean; content: { type: string; text: string }[] };

describe.skipIf(!testDatabaseUrl)('MCP server (9b)', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let app: ReturnType<typeof createApp>;
  let auth: ReturnType<typeof testAuth>;
  const keys = { read: '', write: '', dav: '' };
  const clients: Client[] = [];

  const connect = async (key: string): Promise<Client> => {
    const transport = new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
      requestInit: { headers: { authorization: `Bearer ${key}` } },
      fetch: async (input, init) => app.fetch(new Request(input.toString(), init)),
    });
    const client = new Client({ name: 'homa-test', version: '1.0.0' });
    await client.connect(transport);
    clients.push(client);
    return client;
  };
  const call = async (client: Client, name: string, args: Record<string, unknown> = {}): Promise<ToolResult> =>
    (await client.callTool({ name, arguments: args })) as ToolResult;
  const text = (r: ToolResult): string => r.content.map((c) => c.text).join('\n');

  beforeAll(async () => {
    t = await freshDb();
    auth = testAuth(t.db);
    app = createApp({ db: t.db, auth });
    const res = await app.request('/api/auth/sign-up/email', {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email: 'ada-mcp@example.com', password: 'correct horse battery', name: 'Ada' }),
    });
    const cookie = res.headers.get('set-cookie')?.split(';')[0] ?? '';
    const session = (await (await app.request('/api/auth/get-session', { headers: { cookie } })).json()) as {
      user: { id: string };
    };
    const userId = session.user.id;
    const cals = (await (await app.request('/api/calendars', { headers: { cookie } })).json()) as { id: string }[];
    await createEvent(t.db, userId, {
      calendarId: String(cals[0]?.id),
      summary: 'Dentist appointment',
      description: null,
      location: null,
      start: new Date('2030-03-04T09:00:00Z'),
      end: new Date('2030-03-04T10:00:00Z'),
      allDay: false,
      tz: 'UTC',
      rrule: null,
    });
    keys.read = (await createKey(auth, userId, { name: 'r', scopes: ['read'], expiresInDays: null })).key;
    keys.write = (await createKey(auth, userId, { name: 'w', scopes: ['read', 'write'], expiresInDays: null })).key;
    keys.dav = (await createKey(auth, userId, { name: 'd', scopes: ['dav'], expiresInDays: null })).key;
  });
  afterAll(async () => {
    for (const c of clients) await c.close();
    await t?.drop();
  });

  test('needs a read or write key', async () => {
    const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
    const headers = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    const none = await app.request('/mcp', { method: 'POST', headers, body });
    expect(none.status).toBe(401);
    expect(none.headers.get('www-authenticate')).toContain('Bearer');
    const bad = await app.request('/mcp', {
      method: 'POST',
      headers: { ...headers, authorization: 'Bearer homa_x' },
      body,
    });
    expect(bad.status).toBe(401);
    const dav = await app.request('/mcp', {
      method: 'POST',
      headers: { ...headers, authorization: `Bearer ${keys.dav}` },
      body,
    });
    expect(dav.status).toBe(403);
  });

  test('initialize and tools/list', async () => {
    const client = await connect(keys.read);
    const { tools } = await client.listTools();
    expect(tools.map((x) => x.name).sort()).toEqual(
      [
        'complete_task',
        'confirm_plan',
        'create_event',
        'create_task',
        'delete_event',
        'find_free_time',
        'list_events',
        'list_routines',
        'list_tasks',
        'mark_session',
        'plan_tasks',
        'search',
        'update_event',
      ].sort(),
    );
    const listEvents = tools.find((x) => x.name === 'list_events');
    expect(Object.keys(listEvents?.inputSchema.properties ?? {})).toEqual(['from', 'to']);
  });

  test('list_events, find_free_time and search read with a read key', async () => {
    const client = await connect(keys.read);
    const events = await call(client, 'list_events', { from: '2030-03-04T00:00:00Z', to: '2030-03-05T00:00:00Z' });
    expect(events.isError).toBeFalsy();
    expect(text(events)).toContain('Dentist appointment');

    const free = await call(client, 'find_free_time', {
      from: '2030-03-04T08:00:00Z',
      to: '2030-03-04T12:00:00Z',
      minutes: 30,
    });
    expect(free.isError).toBeFalsy();
    expect(JSON.parse(text(free))).toEqual({
      free: [
        { start: '2030-03-04T08:00:00.000Z', end: '2030-03-04T09:00:00.000Z' },
        { start: '2030-03-04T10:00:00.000Z', end: '2030-03-04T12:00:00.000Z' },
      ],
    });

    expect(text(await call(client, 'search', { q: 'dentist' }))).toContain('Dentist appointment');
  });

  test('write tools are refused for a read key and work with a write key', async () => {
    const reader = await connect(keys.read);
    const refused = await call(reader, 'create_task', { title: 'Buy milk' });
    expect(refused.isError).toBe(true);
    expect(text(refused)).toContain('read-only');

    const writer = await connect(keys.write);
    const made = await call(writer, 'create_task', { title: 'Buy milk' });
    expect(made.isError).toBeFalsy();
    const id = (JSON.parse(text(made)) as { id: string }).id;
    expect(text(await call(writer, 'list_tasks'))).toContain('Buy milk');
    expect((await call(writer, 'complete_task', { id })).isError).toBeFalsy();
    expect(text(await call(writer, 'list_tasks'))).not.toContain('Buy milk');

    const event = await call(writer, 'create_event', {
      summary: 'Call with Bob',
      start: '2030-03-05T15:00:00Z',
      end: '2030-03-05T15:30:00Z',
    });
    expect(event.isError).toBeFalsy();
    const eventId = (JSON.parse(text(event)) as { id: string }).id;
    expect((await call(writer, 'update_event', { id: eventId, summary: 'Call with Bob (moved)' })).isError).toBeFalsy();
    expect(
      text(await call(writer, 'list_events', { from: '2030-03-05T00:00:00Z', to: '2030-03-06T00:00:00Z' })),
    ).toContain('(moved)');
    expect((await call(writer, 'delete_event', { id: eventId })).isError).toBeFalsy();
  });

  test('a REST error comes back as a tool error', async () => {
    const writer = await connect(keys.write);
    const res = await call(writer, 'complete_task', { id: crypto.randomUUID() });
    expect(res.isError).toBe(true);
    expect(text(res)).toContain('Not found');
  });
});
