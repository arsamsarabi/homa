// The CalDAV server (RFC 4918, 4791, 6578, 6764) over a DavStore, for one signed-in person.
//
// URLs, under /dav:
//   /dav/                                  the root: points at the principal
//   /dav/principals/<user>/                the principal: points at the calendar home
//   /dav/calendars/<user>/                 the home: one collection per calendar, and `tasks`
//   /dav/calendars/<user>/<calendar>/      a calendar collection
//   /dav/calendars/<user>/<calendar>/<name>.ics   one object (a series with its overrides, or a task)
//
// The ctag and sync-token are the collection's highest change number; ETags are an object's own.
// Making, moving and copying collections or objects is refused (make calendars in Homa), and so
// is PROPPATCH (names and colours are set in Homa too).
import { ForbiddenError, NotFoundError, ReadOnlyError, TooManyRequestsError, ValidationError } from '@homa/core';
import type { Element } from '@xmldom/xmldom';
import { type DavCollection, type DavStore, PreconditionFailed, type TimeRange } from './store';
import {
  APPLE,
  boundedProps,
  CALDAV,
  CS,
  child,
  children,
  DAV,
  type DavResponse,
  errorBody,
  escapeText,
  is,
  key,
  multistatus,
  type PropKey,
  parseBody,
  propKeys,
  propNames,
  text,
} from './xml';

export const DAV_ROOT = '/dav';
const SYNC_TOKEN_PREFIX = 'http://homa.app/ns/sync/';
/** Largest request body read (PUT objects and REPORT/PROPFIND bodies). */
export const MAX_BODY_BYTES = 5 * 1024 * 1024;

const XML = { 'content-type': 'application/xml; charset=utf-8' };
const ALLOW = 'OPTIONS, GET, HEAD, PUT, DELETE, PROPFIND, PROPPATCH, REPORT';
export const DAV_HEADERS: Record<string, string> = { DAV: '1, 3, calendar-access', Allow: ALLOW };

const P = {
  resourcetype: key(DAV, 'resourcetype'),
  displayname: key(DAV, 'displayname'),
  currentUserPrincipal: key(DAV, 'current-user-principal'),
  principalUrl: key(DAV, 'principal-URL'),
  owner: key(DAV, 'owner'),
  privileges: key(DAV, 'current-user-privilege-set'),
  supportedReports: key(DAV, 'supported-report-set'),
  syncToken: key(DAV, 'sync-token'),
  getetag: key(DAV, 'getetag'),
  getcontenttype: key(DAV, 'getcontenttype'),
  homeSet: key(CALDAV, 'calendar-home-set'),
  addressSet: key(CALDAV, 'calendar-user-address-set'),
  components: key(CALDAV, 'supported-calendar-component-set'),
  calendarData: key(CALDAV, 'calendar-data'),
  ctag: key(CS, 'getctag'),
  color: key(APPLE, 'calendar-color'),
} as const;

/** Properties answered for `<allprop/>` (and an empty PROPFIND body). */
const ALLPROP: PropKey[] = [
  P.resourcetype,
  P.displayname,
  P.currentUserPrincipal,
  P.owner,
  P.privileges,
  P.syncToken,
  P.getetag,
  P.getcontenttype,
  P.homeSet,
  P.components,
  P.ctag,
  P.color,
];

const syncToken = (ctag: number): string => `${SYNC_TOKEN_PREFIX}${ctag}`;

/** The change number in a sync-token, or null if it isn't one of ours. */
export function parseSyncToken(token: string): number | null {
  if (!token.startsWith(SYNC_TOKEN_PREFIX)) return null;
  const n = token.slice(SYNC_TOKEN_PREFIX.length);
  return /^\d{1,18}$/.test(n) ? Number(n) : null;
}

/** An iCalendar UTC time (`20261203T090000Z`) as a Date; ValidationError otherwise. */
export function parseUtc(value: string): Date {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value.trim());
  if (!m) throw new ValidationError(`Not a UTC date-time: ${value.slice(0, 40)}`);
  const [y, mo, d, h, mi, se] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  return new Date(Date.UTC(y, mo - 1, d, h, mi, se));
}

/** A calendar-query `<filter>`: the component asked for and its time range, if any. */
export function parseFilter(filter: Element | undefined): { component: string | null; range: TimeRange | null } {
  const vcal = filter
    ? children(filter, CALDAV, 'comp-filter').find((c) => c.getAttribute('name')?.toUpperCase() === 'VCALENDAR')
    : undefined;
  const comp = child(vcal, CALDAV, 'comp-filter');
  if (!comp) return { component: null, range: null };
  const tr = child(comp, CALDAV, 'time-range');
  const at = (name: string): Date | null => {
    const v = tr?.getAttribute(name);
    return v ? parseUtc(v) : null;
  };
  return {
    component: comp.getAttribute('name')?.toUpperCase() ?? null,
    range: tr ? { start: at('start'), end: at('end') } : null,
  };
}

/** What a request path names. */
type Target =
  | { kind: 'root' }
  | { kind: 'principal' }
  | { kind: 'home' }
  | { kind: 'collection'; c: DavCollection }
  | { kind: 'object'; c: DavCollection; name: string };

const enc: (s: string) => string = encodeURIComponent;

function hrefs(userId: string): {
  principal: string;
  home: string;
  collection: (c: DavCollection) => string;
  object: (c: DavCollection, name: string) => string;
} {
  const home = `${DAV_ROOT}/calendars/${enc(userId)}/`;
  return {
    principal: `${DAV_ROOT}/principals/${enc(userId)}/`,
    home,
    collection: (c: DavCollection): string => `${home}${enc(c.id)}/`,
    object: (c: DavCollection, name: string): string => `${home}${enc(c.id)}/${enc(name)}.ics`,
  };
}

/** Path segments after /dav, decoded; null for a path outside /dav or with bad escapes. */
function segments(pathname: string): string[] | null {
  if (pathname !== DAV_ROOT && !pathname.startsWith(`${DAV_ROOT}/`)) return null;
  try {
    return pathname
      .slice(DAV_ROOT.length)
      .split('/')
      .filter(Boolean)
      .map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
}

class Handler {
  private readonly h: ReturnType<typeof hrefs>;
  private collectionsCache: Promise<DavCollection[]> | null = null;

  constructor(private readonly store: DavStore) {
    this.h = hrefs(store.user.id);
  }

  private collections(): Promise<DavCollection[]> {
    this.collectionsCache ??= this.store.collections();
    return this.collectionsCache;
  }

  /** The target of a path, or null (404). An object path names an object that may not exist yet. */
  async resolve(pathname: string): Promise<Target | null> {
    const s = segments(pathname);
    if (!s) return null;
    if (s.length === 0) return { kind: 'root' };
    const [area, user, cid, name, ...rest] = s;
    if (user !== this.store.user.id || rest.length) return null;
    if (area === 'principals') return cid === undefined ? { kind: 'principal' } : null;
    if (area !== 'calendars') return null;
    if (cid === undefined) return { kind: 'home' };
    const c = (await this.collections()).find((x) => x.id === cid);
    if (!c) return null;
    if (name === undefined) return { kind: 'collection', c };
    if (!name.endsWith('.ics') || name.length === 4) return null;
    return { kind: 'object', c, name: name.slice(0, -4) };
  }

  private privileges(readOnly: boolean): string {
    const p = (n: string): string => `<d:privilege><d:${n}/></d:privilege>`;
    const read = ['read', 'read-current-user-privilege-set'].map(p).join('');
    return readOnly ? read : read + ['write', 'write-content', 'bind', 'unbind'].map(p).join('');
  }

  /** The value (inner XML) of a property on a target, or undefined if it has none. */
  private value(t: Target, k: PropKey, etag?: string): string | undefined {
    const href = (u: string): string => `<d:href>${u}</d:href>`;
    switch (k) {
      case P.currentUserPrincipal:
        return href(this.h.principal);
      case P.resourcetype:
        if (t.kind === 'object') return '';
        if (t.kind === 'principal') return '<d:collection/><d:principal/>';
        if (t.kind === 'collection') return '<d:collection/><c:calendar/>';
        return '<d:collection/>';
      case P.displayname:
        if (t.kind === 'collection') return escapeText(t.c.name);
        if (t.kind === 'principal') return escapeText(this.store.user.name);
        return undefined;
      case P.owner:
        return t.kind === 'root' ? undefined : href(this.h.principal);
      case P.privileges:
        if (t.kind === 'root') return undefined;
        return this.privileges(t.kind === 'collection' || t.kind === 'object' ? t.c.readOnly : true);
      case P.principalUrl:
        return t.kind === 'principal' ? href(this.h.principal) : undefined;
      case P.homeSet:
        return t.kind === 'principal' || t.kind === 'home' ? href(this.h.home) : undefined;
      case P.addressSet:
        return t.kind === 'principal'
          ? `${href(`mailto:${escapeText(this.store.user.email)}`)}${href(this.h.principal)}`
          : undefined;
      case P.components:
        return t.kind === 'collection' ? `<c:comp name="${t.c.component}"/>` : undefined;
      case P.supportedReports:
        return t.kind === 'collection'
          ? ['c:calendar-query', 'c:calendar-multiget', 'd:sync-collection']
              .map((r) => `<d:supported-report><d:report><${r}/></d:report></d:supported-report>`)
              .join('')
          : undefined;
      case P.ctag:
        return t.kind === 'collection' ? String(t.c.ctag) : undefined;
      case P.syncToken:
        return t.kind === 'collection' ? syncToken(t.c.ctag) : undefined;
      case P.color:
        return t.kind === 'collection' && t.c.color ? `${t.c.color}FF` : undefined;
      case P.getetag:
        return t.kind === 'object' && etag ? escapeText(etag) : undefined;
      case P.getcontenttype:
        return t.kind === 'object'
          ? `text/calendar; charset=utf-8; component=${t.c.component.toLowerCase()}`
          : undefined;
      default:
        return undefined;
    }
  }

  private response(href: string, t: Target, props: readonly PropKey[], etag?: string, ics?: string): DavResponse {
    const found = new Map<PropKey, string>();
    const missing: PropKey[] = [];
    for (const k of props) {
      const v = k === P.calendarData && ics !== undefined ? escapeText(ics) : this.value(t, k, etag);
      if (v === undefined) missing.push(k);
      else found.set(k, v);
    }
    return { href, found, missing };
  }

  private hrefOf(t: Target): string {
    switch (t.kind) {
      case 'root':
        return `${DAV_ROOT}/`;
      case 'principal':
        return this.h.principal;
      case 'home':
        return this.h.home;
      case 'collection':
        return this.h.collection(t.c);
      case 'object':
        return this.h.object(t.c, t.name);
    }
  }

  async propfind(t: Target, body: Element | null, depth: string): Promise<Response> {
    if (body && !is(body, DAV, 'propfind')) throw new ValidationError('Expected a propfind body');
    const prop = child(body ?? undefined, DAV, 'prop');
    const props = prop ? propKeys(prop) : ALLPROP;
    const allprop = !prop;
    // allprop answers only what each resource has; a listed prop it lacks is a 404 propstat.
    const answer = (href: string, target: Target, etag?: string): DavResponse => {
      const r = this.response(href, target, props, etag);
      return allprop && 'missing' in r ? { ...r, missing: [] } : r;
    };
    const out: DavResponse[] = [];
    if (t.kind === 'object') {
      const [o] = await this.store.get(t.c, [t.name]);
      if (!o) return new Response('Not found', { status: 404 });
      out.push(answer(this.hrefOf(t), t, o.etag));
    } else {
      out.push(answer(this.hrefOf(t), t));
    }
    if (depth !== '0') {
      if (t.kind === 'home')
        for (const c of await this.collections()) out.push(answer(this.h.collection(c), { kind: 'collection', c }));
      if (t.kind === 'collection')
        for (const o of await this.store.list(t.c, null))
          out.push(answer(this.h.object(t.c, o.name), { kind: 'object', c: t.c, name: o.name }, o.etag));
    }
    return new Response(multistatus(out), { status: 207, headers: XML });
  }

  /** Responses for objects listed with their ETags; calendar-data is fetched only when asked for. */
  private async listed(
    c: DavCollection,
    list: readonly { name: string; etag: string }[],
    props: readonly PropKey[],
  ): Promise<DavResponse[]> {
    if (props.includes(P.calendarData))
      return this.fetched(
        c,
        list.map((o) => o.name),
        props,
      );
    return list.map(({ name, etag }) =>
      this.response(this.h.object(c, name), { kind: 'object', c, name }, props, etag),
    );
  }

  /** Responses for these names, read from the store; a missing one is a 404 response. */
  private async fetched(c: DavCollection, names: readonly string[], props: readonly PropKey[]): Promise<DavResponse[]> {
    const found = new Map((await this.store.get(c, names)).map((o) => [o.name, o]));
    return names.map((name): DavResponse => {
      const o = found.get(name);
      const href = this.h.object(c, name);
      return o ? this.response(href, { kind: 'object', c, name }, props, o.etag, o.ics) : { href, status: 404 };
    });
  }

  async report(t: Target, body: Element | null): Promise<Response> {
    if (!body) throw new ValidationError('A REPORT needs a body');
    const c = t.kind === 'collection' || t.kind === 'object' ? t.c : null;
    if (!c) return forbidden('Reports run on a calendar');
    const props = propKeys(child(body, DAV, 'prop'));

    if (is(body, CALDAV, 'calendar-query')) {
      const { component, range } = parseFilter(child(body, CALDAV, 'filter'));
      const list = component && component !== c.component ? [] : await this.store.list(c, range);
      const scoped = t.kind === 'object' ? list.filter((o) => o.name === t.name) : list;
      return new Response(multistatus(await this.listed(c, scoped, props)), { status: 207, headers: XML });
    }

    if (is(body, CALDAV, 'calendar-multiget')) {
      const out: DavResponse[] = [];
      // Once each: a body repeating one href must not multiply the answer.
      const wanted = new Set<string>();
      for (const h of children(body, DAV, 'href').map(text)) {
        let path: string;
        try {
          path = new URL(h, 'http://x').pathname;
        } catch {
          continue;
        }
        const target = await this.resolve(path);
        if (target?.kind === 'object' && target.c.id === c.id) wanted.add(target.name);
        else out.push({ href: h, status: 404 });
      }
      out.push(...(await this.fetched(c, [...wanted], props)));
      return new Response(multistatus(out), { status: 207, headers: XML });
    }

    if (is(body, DAV, 'sync-collection')) {
      if (t.kind !== 'collection') return forbidden('sync-collection runs on a calendar');
      const token = text(child(body, DAV, 'sync-token'));
      if (!token) {
        const list = await this.store.list(c, null);
        return new Response(multistatus(await this.listed(c, list, props), syncToken(c.ctag)), {
          status: 207,
          headers: XML,
        });
      }
      const since = parseSyncToken(token);
      if (since === null || since > c.ctag)
        return new Response(errorBody(key(DAV, 'valid-sync-token')), { status: 403, headers: XML });
      const changes = await this.store.changes(c, since);
      const next = Math.max(since, ...changes.map((x) => x.seq));
      const live = changes.filter((x) => !x.deleted);
      const gone: DavResponse[] = changes
        .filter((x) => x.deleted)
        .map((x) => ({ href: this.h.object(c, x.name), status: 404 }));
      const changed = await this.fetched(
        c,
        live.map((x) => x.name),
        props,
      );
      return new Response(multistatus([...changed, ...gone], syncToken(next)), {
        status: 207,
        headers: XML,
      });
    }

    return forbidden('That report is not supported');
  }

  async get(t: Target, head: boolean): Promise<Response> {
    if (t.kind !== 'object') return new Response('Not a calendar object', { status: 405, headers: DAV_HEADERS });
    const [o] = await this.store.get(t.c, [t.name]);
    if (!o) return new Response('Not found', { status: 404 });
    return new Response(head ? null : o.ics, {
      status: 200,
      headers: { 'content-type': 'text/calendar; charset=utf-8', etag: o.etag },
    });
  }

  async put(t: Target, req: Request, body: string): Promise<Response> {
    if (t.kind !== 'object') return forbidden('Objects go inside a calendar');
    if (t.c.readOnly) return forbidden('This calendar is read-only');
    const pre = { ifMatch: req.headers.get('if-match'), ifNoneMatch: req.headers.get('if-none-match') };
    const { etag, created } = await this.store.put(t.c, t.name, body, pre);
    return new Response(null, { status: created ? 201 : 204, headers: { etag } });
  }

  async delete(t: Target, req: Request): Promise<Response> {
    if (t.kind !== 'object') return forbidden('Delete calendars in Homa');
    if (t.c.readOnly) return forbidden('This calendar is read-only');
    const pre = { ifMatch: req.headers.get('if-match'), ifNoneMatch: null };
    await this.store.remove(t.c, t.name, pre);
    return new Response(null, { status: 204 });
  }

  /** PROPPATCH: every property is refused (403), in one multistatus. */
  proppatch(t: Target, body: Element | null): Response {
    const props = body
      ? boundedProps(
          [...children(body, DAV, 'set'), ...children(body, DAV, 'remove')].flatMap((s) =>
            propNames(child(s, DAV, 'prop')),
          ),
        )
      : [];
    return new Response(multistatus([{ href: this.hrefOf(t), found: new Map(), missing: [], forbidden: props }]), {
      status: 207,
      headers: XML,
    });
  }
}

const forbidden = (message: string): Response => new Response(message, { status: 403 });

/** Reads at most MAX_BODY_BYTES of the body, counting as it streams; null (and stops) when it's larger. */
export async function readBody(req: Request): Promise<string | null> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY_BYTES) return null;
  if (!req.body) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/**
 * Answers one CalDAV request for the store's person. Domain errors map to statuses here:
 * NotFound 404, Validation 400, Forbidden and ReadOnly 403, PreconditionFailed 412, TooMany 429.
 * @example const res = await handleDav(req, store);
 */
export async function handleDav(req: Request, store: DavStore): Promise<Response> {
  const method = req.method.toUpperCase();
  if (method === 'OPTIONS') return new Response(null, { status: 200, headers: DAV_HEADERS });
  const handler = new Handler(store);
  try {
    const t = await handler.resolve(new URL(req.url).pathname);
    if (!t) return new Response('Not found', { status: 404 });
    switch (method) {
      case 'GET':
      case 'HEAD':
        return await handler.get(t, method === 'HEAD');
      case 'DELETE':
        return await handler.delete(t, req);
    }
    if (!['PROPFIND', 'REPORT', 'PUT', 'PROPPATCH'].includes(method))
      return forbidden('Not supported here: make and move calendars in Homa');
    const raw = await readBody(req);
    if (raw === null) return new Response('Request body too large', { status: 413 });
    switch (method) {
      case 'PUT':
        return await handler.put(t, req, raw);
      case 'PROPFIND':
        return await handler.propfind(t, parseBody(raw), req.headers.get('depth') ?? '1');
      case 'REPORT':
        return await handler.report(t, parseBody(raw));
      default:
        return handler.proppatch(t, parseBody(raw));
    }
  } catch (err) {
    if (err instanceof NotFoundError) return new Response('Not found', { status: 404 });
    if (err instanceof ValidationError) return new Response(err.message, { status: 400 });
    if (err instanceof ForbiddenError || err instanceof ReadOnlyError)
      return new Response(err.message, { status: 403 });
    if (err instanceof PreconditionFailed) return new Response('Precondition failed', { status: 412 });
    if (err instanceof TooManyRequestsError) return new Response(err.message, { status: 429 });
    throw err;
  }
}
