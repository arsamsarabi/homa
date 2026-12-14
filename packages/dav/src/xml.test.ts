import { describe, expect, test } from 'bun:test';
import { ValidationError } from '@homa/core';
import { CALDAV, child, DAV, element, errorBody, key, multistatus, parseBody, propKeys } from './xml';

describe('request XML', () => {
  test('prefixes and default namespaces read the same', () => {
    const a = parseBody(
      '<D:propfind xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:prop><D:displayname/><C:calendar-home-set/></D:prop></D:propfind>',
    );
    const b = parseBody(
      '<propfind xmlns="DAV:"><prop><displayname/><calendar-home-set xmlns="urn:ietf:params:xml:ns:caldav"/></prop></propfind>',
    );
    const want = [key(DAV, 'displayname'), key(CALDAV, 'calendar-home-set')];
    expect(propKeys(child(a ?? undefined, DAV, 'prop'))).toEqual(want);
    expect(propKeys(child(b ?? undefined, DAV, 'prop'))).toEqual(want);
  });

  test('an empty body is null; garbage is a ValidationError', () => {
    expect(parseBody('  ')).toBeNull();
    expect(() => parseBody('not xml <')).toThrow(ValidationError);
  });
});

describe('multistatus', () => {
  test('found, missing and deleted responses, with a sync-token, escaped', () => {
    const xml = multistatus(
      [
        {
          href: '/dav/a&b.ics',
          found: new Map([[key(DAV, 'displayname'), 'Work &amp; home']]),
          missing: [key('urn:x', 'odd')],
        },
        { href: '/dav/gone.ics', status: 404 },
      ],
      'http://homa.app/ns/sync/3',
    );
    expect(xml).toContain('<d:href>/dav/a&amp;b.ics</d:href>');
    expect(xml).toContain('<d:displayname>Work &amp; home</d:displayname>');
    expect(xml).toContain('<x:odd xmlns:x="urn:x"/>');
    expect(xml).toContain('HTTP/1.1 404 Not Found');
    expect(xml).toContain('<d:sync-token>http://homa.app/ns/sync/3</d:sync-token>');
    // It parses back as XML.
    expect(parseBody(xml)?.localName).toBe('multistatus');
  });

  test('characters XML cannot hold are dropped from hrefs and tokens', () => {
    const xml = multistatus([{ href: '/dav/a\u0001\uFFFF\uD800.ics', status: 404 }], 't\u000Bk');
    expect(xml).toContain('<d:href>/dav/a.ics</d:href>');
    expect(xml).toContain('<d:sync-token>tk</d:sync-token>');
  });

  test('error bodies and elements', () => {
    expect(errorBody(key(DAV, 'valid-sync-token'))).toContain('<d:valid-sync-token/>');
    expect(element(key(CALDAV, 'calendar'))).toBe('<c:calendar/>');
  });
});
