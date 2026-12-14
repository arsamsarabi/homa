// WebDAV XML for the server side: request bodies are read with namespaces resolved (clients send
// the same PROPFIND with D:, d: or a default namespace), and 207 multistatus answers are built as
// strings with fixed prefixes. Properties are keyed `{namespace}name`.

import { ValidationError } from '@homa/core';
import { DOMParser, type Element, type Node } from '@xmldom/xmldom';

export const DAV = 'DAV:';
export const CALDAV = 'urn:ietf:params:xml:ns:caldav';
export const CS = 'http://calendarserver.org/ns/';
export const APPLE = 'http://apple.com/ns/ical/';

const PREFIX: Record<string, string> = { [DAV]: 'd', [CALDAV]: 'c', [CS]: 'cs', [APPLE]: 'a' };

/** A property name, as `{namespace}localName`. */
export type PropKey = string;
export const key = (ns: string, name: string): PropKey => `{${ns}}${name}`;

/** The namespace and local name in a key. */
export function splitKey(k: PropKey): { ns: string; name: string } {
  const end = k.indexOf('}');
  return { ns: k.slice(1, end), name: k.slice(end + 1) };
}

/** The root element of a request body, or null for an empty body. Throws ValidationError if it isn't XML. */
export function parseBody(xml: string): Element | null {
  if (!xml.trim()) return null;
  let root: Element | null = null;
  try {
    root = new DOMParser({ onError: () => undefined }).parseFromString(xml, 'application/xml').documentElement;
  } catch {
    root = null;
  }
  if (!root) throw new ValidationError('The request body is not XML');
  return root;
}

const elements = (node: Node): Element[] => Array.from(node.childNodes).filter((n): n is Element => n.nodeType === 1);

export const children = (el: Element, ns: string, name: string): Element[] =>
  elements(el).filter((c) => c.namespaceURI === ns && c.localName === name);

export const child = (el: Element | undefined, ns: string, name: string): Element | undefined =>
  el ? children(el, ns, name)[0] : undefined;

export const text = (el: Element | undefined): string => (el?.textContent ?? '').trim();

// Every name asked for is echoed once per object, so they are capped: Apple's clients ask for about 45.
const MAX_PROPS = 64;
const MAX_PROPS_LENGTH = 4096;

/** Each name once; ValidationError (400) for more, or longer, than any client needs. */
export function boundedProps(keys: readonly PropKey[]): PropKey[] {
  const once = [...new Set(keys)];
  if (once.length > MAX_PROPS || once.join('').length > MAX_PROPS_LENGTH) {
    throw new ValidationError('Too many properties asked for');
  }
  return once;
}

/** The names in a `<prop>` element as sent: pass them through boundedProps before answering. */
export const propNames = (prop: Element | undefined): PropKey[] =>
  prop ? elements(prop).map((p) => key(p.namespaceURI ?? '', p.localName ?? '')) : [];

/** The property names asked for in a `<prop>` element, bounded. */
export const propKeys = (prop: Element | undefined): PropKey[] => boundedProps(propNames(prop));

/** Whether `el` is `{ns}name`. */
export const is = (el: Element | null | undefined, ns: string, name: string): boolean =>
  !!el && el.namespaceURI === ns && el.localName === name;

/** Outside XML 1.0's Char: one of these anywhere makes the whole answer unreadable. */
const NOT_XML = /[^\t\n\r\x20-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/gu;

export const escapeText = (s: string): string =>
  s.replace(NOT_XML, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const escapeXml = (s: string): string => escapeText(s).replace(/"/g, '&quot;');

/** An element for a property: `<d:displayname>inner</d:displayname>`, declaring unknown namespaces inline. */
export function element(k: PropKey, inner = ''): string {
  const { ns, name } = splitKey(k);
  const p = PREFIX[ns];
  const tag = p ? `${p}:${name}` : `x:${name}`;
  const decl = p ? '' : ns ? ` xmlns:x="${escapeXml(ns)}"` : ' xmlns:x=""';
  return inner ? `<${tag}${decl}>${inner}</${tag}>` : `<${tag}${decl}/>`;
}

const STATUS: Record<number, string> = {
  200: 'OK',
  403: 'Forbidden',
  404: 'Not Found',
};
const statusLine = (code: number): string => `<d:status>HTTP/1.1 ${code} ${STATUS[code] ?? ''}</d:status>`;

/** One `<response>`: found properties (key → inner XML) and the names of ones not found or refused. */
export type DavResponse =
  | { href: string; found: Map<PropKey, string>; missing: PropKey[]; forbidden?: PropKey[] }
  | { href: string; status: 404 };

function responseXml(r: DavResponse): string {
  const href = `<d:href>${escapeXml(r.href)}</d:href>`;
  if ('status' in r) return `<d:response>${href}${statusLine(r.status)}</d:response>`;
  const stat = (code: number, props: string[]): string =>
    props.length ? `<d:propstat><d:prop>${props.join('')}</d:prop>${statusLine(code)}</d:propstat>` : '';
  return `<d:response>${href}${stat(
    200,
    [...r.found].map(([k, v]) => element(k, v)),
  )}${stat(
    404,
    r.missing.map((k) => element(k)),
  )}${stat(
    403,
    (r.forbidden ?? []).map((k) => element(k)),
  )}</d:response>`;
}

const HEAD = '<?xml version="1.0" encoding="utf-8"?>';
const NAMESPACES = Object.entries(PREFIX)
  .map(([ns, p]) => ` xmlns:${p}="${ns}"`)
  .join('');

/** A 207 multistatus body, with a sync-token when the report gives one. */
export function multistatus(responses: readonly DavResponse[], syncToken?: string): string {
  const token = syncToken === undefined ? '' : `<d:sync-token>${escapeXml(syncToken)}</d:sync-token>`;
  return `${HEAD}<d:multistatus${NAMESPACES}>${responses.map(responseXml).join('')}${token}</d:multistatus>`;
}

/** A DAV `<error>` body naming one precondition, such as `{DAV:}valid-sync-token`. */
export const errorBody = (k: PropKey): string => `${HEAD}<d:error${NAMESPACES}>${element(k)}</d:error>`;
