import { beforeEach, describe, expect, test } from 'bun:test';
import { ForbiddenError, NotFoundError, ValidationError } from '@homa/core';
import { DOMParser } from '@xmldom/xmldom';
import { handleDav, parseFilter, parseSyncToken, parseUtc } from './handler';
import {
  checkPreconditions,
  type DavChange,
  type DavCollection,
  type DavStore,
  overlaps,
  PreconditionFailed,
  type TimeRange,
} from './store';

type Obj = { name: string; ics: string; start: Date; end: Date; seq: number; deleted: boolean };

/** An in-memory store: one writable calendar, one read-only, and a tasks list. */
class MemoryStore implements DavStore {
  readonly user = { id: 'u1', name: 'Ada', email: 'ada@example.com' };
  seq = 0;
  objects = new Map<string, Obj[]>([
    ['cal', []],
    ['ro', []],
    ['tasks', []],
  ]);
  async collections(): Promise<DavCollection[]> {
    const ctag = (id: string): number => Math.max(0, ...(this.objects.get(id) ?? []).map((o) => o.seq));
    return [
      { id: 'cal', name: 'Work', color: '#336699', readOnly: false, component: 'VEVENT', ctag: ctag('cal') },
      { id: 'ro', name: 'Holidays', color: null, readOnly: true, component: 'VEVENT', ctag: ctag('ro') },
      { id: 'tasks', name: 'Tasks', color: null, readOnly: false, component: 'VTODO', ctag: ctag('tasks') },
    ];
  }
  private live(c: DavCollection): Obj[] {
    return (this.objects.get(c.id) ?? []).filter((o) => !o.deleted);
  }
  async list(c: DavCollection, range: TimeRange | null) {
    return this.live(c)
      .filter((o) => !range || overlaps(range, o.start, o.end))
      .map((o) => ({ name: o.name, etag: `"${o.seq}"` }));
  }
  async get(c: DavCollection, names: readonly string[]) {
    return this.live(c)
      .filter((o) => names.includes(o.name))
      .map((o) => ({ name: o.name, etag: `"${o.seq}"`, ics: o.ics }));
  }
  async changes(c: DavCollection, since: number): Promise<DavChange[]> {
    return (this.objects.get(c.id) ?? [])
      .filter((o) => o.seq > since)
      .map((o) => ({ name: o.name, deleted: o.deleted, seq: o.seq }));
  }
  async put(c: DavCollection, name: string, ics: string, pre: { ifMatch: string | null; ifNoneMatch: string | null }) {
    if (!ics.includes('BEGIN:VCALENDAR')) throw new ValidationError('Not iCalendar');
    if (ics.includes('RRULE') && name === 'session') throw new ForbiddenError("A session can't repeat");
    const list = this.objects.get(c.id) ?? [];
    const cur = list.find((o) => o.name === name && !o.deleted);
    checkPreconditions(cur ? `"${cur.seq}"` : null, pre);
    const rest = list.filter((o) => o.name !== name);
    const o = { name, ics, start: new Date('2026-12-03T09:00Z'), end: new Date('2026-12-03T10:00Z') };
    this.objects.set(c.id, [...rest, { ...o, seq: ++this.seq, deleted: false }]);
    return { etag: `"${this.seq}"`, created: !cur };
  }
  async remove(c: DavCollection, name: string, pre: { ifMatch: string | null; ifNoneMatch: string | null }) {
    const list = this.objects.get(c.id) ?? [];
    const cur = list.find((o) => o.name === name && !o.deleted);
    if (!cur) throw new NotFoundError();
    checkPreconditions(`"${cur.seq}"`, pre);
    cur.deleted = true;
    cur.seq = ++this.seq;
  }
}

const ICS = 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:a\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n';
const BASE = 'http://homa.test';

let store: MemoryStore;
const send = (method: string, path: string, body?: string, headers: Record<string, string> = {}) =>
  handleDav(new Request(`${BASE}${path}`, { method, body, headers }), store);
const xml = async (res: Response) => new DOMParser().parseFromString(await res.text(), 'application/xml');

const PROPFIND = (props: string) =>
  `<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:cs="http://calendarserver.org/ns/" xmlns:a="http://apple.com/ns/ical/"><d:prop>${props}</d:prop></d:propfind>`;

beforeEach(() => {
  store = new MemoryStore();
});

describe('discovery', () => {
  test('root → principal → calendar home', async () => {
    const root = await send('PROPFIND', '/dav/', PROPFIND('<d:current-user-principal/>'), { depth: '0' });
    expect(root.status).toBe(207);
    expect(await root.text()).toContain('<d:current-user-principal><d:href>/dav/principals/u1/</d:href>');
    const principal = await send(
      'PROPFIND',
      '/dav/principals/u1/',
      PROPFIND('<c:calendar-home-set/><c:calendar-user-address-set/><d:displayname/>'),
      { depth: '0' },
    );
    const body = await principal.text();
    expect(body).toContain('<c:calendar-home-set><d:href>/dav/calendars/u1/</d:href>');
    expect(body).toContain('mailto:ada@example.com');
    expect(body).toContain('<d:displayname>Ada</d:displayname>');
  });

  test('home depth 1 lists collections with ctag, token, components, colour and privileges', async () => {
    await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS);
    const res = await send(
      'PROPFIND',
      '/dav/calendars/u1/',
      PROPFIND(
        '<d:resourcetype/><d:displayname/><cs:getctag/><d:sync-token/><c:supported-calendar-component-set/><a:calendar-color/><d:current-user-privilege-set/>',
      ),
      { depth: '1' },
    );
    const body = await res.text();
    expect(body).toContain('<d:href>/dav/calendars/u1/cal/</d:href>');
    expect(body).toContain('<cs:getctag>1</cs:getctag>');
    expect(body).toContain('<d:sync-token>http://homa.app/ns/sync/1</d:sync-token>');
    expect(body).toContain('<c:comp name="VTODO"/>');
    expect(body).toContain('<a:calendar-color>#336699FF</a:calendar-color>');
    // The read-only calendar has no write privilege; the others do.
    const doc = await xml(new Response(body));
    const responses = Array.from(doc.getElementsByTagNameNS('DAV:', 'response'));
    const priv = (href: string) =>
      responses
        .find((r) => r.getElementsByTagNameNS('DAV:', 'href')[0]?.textContent === href)
        ?.getElementsByTagNameNS('DAV:', 'write').length;
    expect(priv('/dav/calendars/u1/ro/')).toBe(0);
    expect(priv('/dav/calendars/u1/cal/')).toBe(1);
    // A colourless calendar's colour is a 404 propstat, not an empty value.
    expect(body).not.toContain('<a:calendar-color></a:calendar-color>');
  });

  test("another person's paths and unknown collections are 404", async () => {
    expect((await send('PROPFIND', '/dav/calendars/u2/', PROPFIND('<d:displayname/>'))).status).toBe(404);
    expect((await send('PROPFIND', '/dav/calendars/u1/nope/', PROPFIND('<d:displayname/>'))).status).toBe(404);
    expect((await send('GET', '/dav/calendars/u1/cal/missing.ics')).status).toBe(404);
  });

  test('collection depth 1 lists objects with ETags; OPTIONS advertises calendar-access', async () => {
    await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS);
    const res = await send('PROPFIND', '/dav/calendars/u1/cal/', PROPFIND('<d:getetag/><d:getcontenttype/>'), {
      depth: '1',
    });
    const body = await res.text();
    expect(body).toContain('<d:href>/dav/calendars/u1/cal/a.ics</d:href>');
    expect(body).toContain('<d:getetag>"1"</d:getetag>');
    expect(body).toContain('component=vevent');
    const opt = await send('OPTIONS', '/dav/');
    expect(opt.headers.get('DAV')).toContain('calendar-access');
  });
});

describe('objects', () => {
  test('PUT creates (201) and replaces (204); GET has the ETag', async () => {
    const made = await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS, { 'if-none-match': '*' });
    expect(made.status).toBe(201);
    const etag = made.headers.get('etag') ?? '';
    const again = await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS, { 'if-none-match': '*' });
    expect(again.status).toBe(412);
    const stale = await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS, { 'if-match': '"99"' });
    expect(stale.status).toBe(412);
    const ok = await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS, { 'if-match': etag });
    expect(ok.status).toBe(204);
    const got = await send('GET', '/dav/calendars/u1/cal/a.ics');
    expect(got.headers.get('etag')).toBe(ok.headers.get('etag'));
    expect(await got.text()).toBe(ICS);
  });

  test('writes to a read-only calendar are 403; bad bodies 400; store refusals 403', async () => {
    expect((await send('PUT', '/dav/calendars/u1/ro/a.ics', ICS)).status).toBe(403);
    expect((await send('DELETE', '/dav/calendars/u1/ro/a.ics')).status).toBe(403);
    expect((await send('PUT', '/dav/calendars/u1/cal/a.ics', 'hello')).status).toBe(400);
    expect((await send('PUT', '/dav/calendars/u1/cal/session.ics', `${ICS}RRULE`)).status).toBe(403);
  });

  test('a body over 5 MB is 413 even without a Content-Length, read no further than the cap', async () => {
    let pulled = 0;
    const chunk = new Uint8Array(1024 * 1024);
    const stream = new ReadableStream<Uint8Array>({
      pull(ctl) {
        pulled++;
        ctl.enqueue(chunk);
        if (pulled > 50) ctl.close();
      },
    });
    const req = new Request(`${BASE}/dav/calendars/u1/cal/big.ics`, { method: 'PUT', body: stream, duplex: 'half' });
    expect(req.headers.get('content-length')).toBeNull();
    expect((await handleDav(req, store)).status).toBe(413);
    expect(pulled).toBeLessThan(10);
  });

  test('DELETE honours If-Match and is 404 when gone', async () => {
    const made = await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS);
    expect((await send('DELETE', '/dav/calendars/u1/cal/a.ics', undefined, { 'if-match': '"7"' })).status).toBe(412);
    const etag = made.headers.get('etag') ?? '';
    expect((await send('DELETE', '/dav/calendars/u1/cal/a.ics', undefined, { 'if-match': etag })).status).toBe(204);
    expect((await send('DELETE', '/dav/calendars/u1/cal/a.ics')).status).toBe(404);
  });

  test('MKCALENDAR, MOVE and COPY are refused; PROPPATCH refuses each property', async () => {
    expect((await send('MKCALENDAR', '/dav/calendars/u1/new/')).status).toBe(404);
    expect((await send('MKCALENDAR', '/dav/calendars/u1/cal/')).status).toBe(403);
    expect((await send('MOVE', '/dav/calendars/u1/cal/a.ics')).status).toBe(403);
    expect((await send('COPY', '/dav/calendars/u1/cal/a.ics')).status).toBe(403);
    const pp = await send(
      'PROPPATCH',
      '/dav/calendars/u1/cal/',
      '<d:propertyupdate xmlns:d="DAV:" xmlns:a="http://apple.com/ns/ical/"><d:set><d:prop><a:calendar-color>#FF0000</a:calendar-color></d:prop></d:set></d:propertyupdate>',
    );
    expect(pp.status).toBe(207);
    const body = await pp.text();
    expect(body).toContain('<a:calendar-color/>');
    expect(body).toContain('403 Forbidden');
  });
});

describe('reports', () => {
  const QUERY = (comp: string, range = '') =>
    `<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="${comp}">${range}</c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;

  test('calendar-query filters by time range and component', async () => {
    await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS);
    const inRange = await send(
      'REPORT',
      '/dav/calendars/u1/cal/',
      QUERY('VEVENT', '<c:time-range start="20261203T000000Z" end="20261204T000000Z"/>'),
    );
    const body = await inRange.text();
    expect(body).toContain('a.ics');
    expect(body).toContain('BEGIN:VCALENDAR');
    const outside = await send(
      'REPORT',
      '/dav/calendars/u1/cal/',
      QUERY('VEVENT', '<c:time-range start="20261210T000000Z" end="20261211T000000Z"/>'),
    );
    expect(await outside.text()).not.toContain('a.ics');
    const todos = await send('REPORT', '/dav/calendars/u1/cal/', QUERY('VTODO'));
    expect(await todos.text()).not.toContain('a.ics');
  });

  test('calendar-multiget returns data and 404s', async () => {
    await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS);
    const res = await send(
      'REPORT',
      '/dav/calendars/u1/cal/',
      `<c:calendar-multiget xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><d:href>${BASE}/dav/calendars/u1/cal/a.ics</d:href><d:href>/dav/calendars/u1/cal/b.ics</d:href></c:calendar-multiget>`,
    );
    const body = await res.text();
    expect(body).toContain('<d:getetag>"1"</d:getetag>');
    expect(body).toContain('UID:a');
    expect(body).toMatch(/b\.ics<\/d:href><d:status>HTTP\/1.1 404/);
  });

  const SYNC = (token: string) =>
    `<d:sync-collection xmlns:d="DAV:"><d:sync-token>${token}</d:sync-token><d:sync-level>1</d:sync-level><d:prop><d:getetag/></d:prop></d:sync-collection>`;

  test('sync-collection: initial, delta with deletions, and a bad token', async () => {
    await send('PUT', '/dav/calendars/u1/cal/a.ics', ICS);
    const first = await (await send('REPORT', '/dav/calendars/u1/cal/', SYNC(''))).text();
    expect(first).toContain('a.ics');
    const token = /<d:sync-token>([^<]+)</.exec(first)?.[1] ?? '';
    expect(token).toBe('http://homa.app/ns/sync/1');

    await send('PUT', '/dav/calendars/u1/cal/b.ics', ICS);
    await send('DELETE', '/dav/calendars/u1/cal/a.ics');
    const delta = await (await send('REPORT', '/dav/calendars/u1/cal/', SYNC(token))).text();
    expect(delta).toContain('<d:href>/dav/calendars/u1/cal/b.ics</d:href><d:propstat>');
    expect(delta).toMatch(/a\.ics<\/d:href><d:status>HTTP\/1.1 404/);
    expect(delta).toContain('<d:sync-token>http://homa.app/ns/sync/3</d:sync-token>');

    const bad = await send('REPORT', '/dav/calendars/u1/cal/', SYNC('http://homa.app/ns/sync/999'));
    expect(bad.status).toBe(403);
    expect(await bad.text()).toContain('valid-sync-token');
    expect((await send('REPORT', '/dav/calendars/u1/cal/', SYNC('garbage'))).status).toBe(403);
  });

  test('unknown reports are 403', async () => {
    const res = await send('REPORT', '/dav/calendars/u1/cal/', '<d:expand-property xmlns:d="DAV:"/>');
    expect(res.status).toBe(403);
  });
});

describe('helpers', () => {
  test('time ranges', () => {
    const r = { start: new Date('2026-12-03T00:00Z'), end: new Date('2026-12-04T00:00Z') };
    expect(overlaps(r, new Date('2026-12-02T23:00Z'), new Date('2026-12-03T01:00Z'))).toBe(true);
    expect(overlaps(r, new Date('2026-12-02T23:00Z'), new Date('2026-12-03T00:00Z'))).toBe(false);
    expect(overlaps(r, new Date('2026-12-04T00:00Z'), new Date('2026-12-04T01:00Z'))).toBe(false);
    // An instant at the range start counts.
    expect(overlaps(r, r.start, r.start)).toBe(true);
    expect(overlaps({ start: null, end: null }, r.start, r.end)).toBe(true);
    expect(parseUtc('20261203T090000Z').toISOString()).toBe('2026-12-03T09:00:00.000Z');
    expect(() => parseUtc('2026-12-03')).toThrow(ValidationError);
    const doc = new DOMParser().parseFromString(
      '<c:filter xmlns:c="urn:ietf:params:xml:ns:caldav"><c:comp-filter name="VCALENDAR"><c:comp-filter name="vtodo"><c:time-range start="20261203T000000Z"/></c:comp-filter></c:comp-filter></c:filter>',
      'application/xml',
    );
    expect(parseFilter(doc.documentElement ?? undefined)).toEqual({
      component: 'VTODO',
      range: { start: new Date('2026-12-03T00:00Z'), end: null },
    });
    expect(parseSyncToken('http://homa.app/ns/sync/12')).toBe(12);
    expect(parseSyncToken('http://homa.app/ns/sync/x')).toBeNull();
  });

  test('preconditions', () => {
    expect(() => checkPreconditions(null, { ifMatch: '*', ifNoneMatch: null })).toThrow(PreconditionFailed);
    expect(() => checkPreconditions('"1"', { ifMatch: 'W/"1"', ifNoneMatch: null })).not.toThrow();
    expect(() => checkPreconditions('"1"', { ifMatch: null, ifNoneMatch: '*' })).toThrow(PreconditionFailed);
    expect(() => checkPreconditions(null, { ifMatch: null, ifNoneMatch: '*' })).not.toThrow();
  });
});

describe('limits on what an answer can hold', () => {
  const NS = 'xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"';
  const many = (from: number, n: number) => Array.from({ length: n }, (_, i) => `<d:p${from + i}/>`).join('');
  const set = (props: string) => `<d:set><d:prop>${props}</d:prop></d:set>`;
  const patch = (sets: string) => `<d:propertyupdate ${NS}>${sets}</d:propertyupdate>`;
  const multiget = (props: string, hrefs: string) =>
    `<c:calendar-multiget ${NS}><d:prop>${props}</d:prop>${hrefs}</c:calendar-multiget>`;
  const CAL = '/dav/calendars/u1/cal/';

  test('a property or href asked for again is answered once', async () => {
    await send('PUT', `${CAL}a.ics`, ICS);
    const found = await (await send('PROPFIND', CAL, PROPFIND('<d:getetag/>'.repeat(5000)), { depth: '1' })).text();
    expect(found.match(/<d:getetag[ />]/g)).toHaveLength(2); // the collection and its one object
    const body = multiget('<c:calendar-data/>'.repeat(100), `<d:href>${CAL}a.ics</d:href>`.repeat(100));
    const got = await (await send('REPORT', CAL, body)).text();
    expect(got.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
  });

  test('too many or too long property names are refused', async () => {
    expect((await send('PROPFIND', CAL, PROPFIND(many(0, 64)))).status).toBe(207);
    expect((await send('PROPFIND', CAL, PROPFIND(many(0, 65)))).status).toBe(400);
    expect((await send('PROPFIND', CAL, PROPFIND(`<x:p xmlns:x="${'n'.repeat(5000)}"/>`))).status).toBe(400);
    expect((await send('REPORT', CAL, multiget(many(0, 65), ''))).status).toBe(400);
    // Counted across every set and remove, not one block at a time.
    expect((await send('PROPPATCH', CAL, patch(set(many(0, 40)) + set(many(40, 40))))).status).toBe(400);
  });

  test('characters XML cannot hold never reach an answer', async () => {
    store = new (class extends MemoryStore {
      override readonly user = { id: 'u1', name: 'A\u0001￿da', email: 'ada@example.com' };
    })();
    await send('PUT', `${CAL}a.ics`, ICS.replace('UID:a', 'UID:a\r\nSUMMARY:x\u0001￿y'));
    const bad = /[^\t\n\r\x20-퟿-�\u{10000}-\u{10FFFF}]/u;
    const who = await (await send('PROPFIND', '/dav/principals/u1/', PROPFIND('<d:displayname/>'))).text();
    expect(who).toContain('<d:displayname>Ada</d:displayname>');
    const data = await (
      await send('REPORT', CAL, multiget('<c:calendar-data/>', `<d:href>${CAL}a.ics</d:href>`))
    ).text();
    expect(data).toContain('SUMMARY:xy');
    expect(data).not.toMatch(bad);
  });
});
