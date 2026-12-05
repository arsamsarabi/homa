import { describe, expect, test } from 'bun:test';
import { assessUpdate, createUpdateCheck, parseVersion, type Release } from './update-check';

const rel = (tag: string, body = ''): Release => ({ tag_name: tag, body, html_url: `https://example.test/${tag}` });

describe('update check', () => {
  test('only plain X.Y.Z versions count', () => {
    expect(parseVersion('v1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('1.2.3')).toEqual([1, 2, 3]);
    expect(parseVersion('v1.2.3-rc.1')).toBeNull();
  });

  test('the newest newer release, and how big the jump is', () => {
    expect(assessUpdate('1.1.0', [rel('v1.1.0'), rel('v1.0.0')])).toBeNull();
    expect(assessUpdate('1.1.0', [rel('v1.1.1')])?.level).toBe('patch');
    expect(assessUpdate('1.1.0', [rel('v1.1.1'), rel('v1.2.0')])).toEqual({
      latest: '1.2.0',
      level: 'minor',
      url: 'https://example.test/v1.2.0',
    });
    expect(assessUpdate('1.1.0', [rel('v2.0.0'), rel('v2.1.0-rc.1')])?.level).toBe('major');
  });

  test('a Breaking section in any release in between makes the jump breaking', () => {
    const releases = [rel('v1.3.0'), rel('v1.2.0', 'Some notes\n\n### Breaking\n\nRun the migration.')];
    expect(assessUpdate('1.1.0', releases)).toMatchObject({ latest: '1.3.0', level: 'breaking' });
    // Already past the breaking one: just a minor jump.
    expect(assessUpdate('1.2.0', releases)?.level).toBe('minor');
  });

  test('drafts and an unparseable running version give nothing', () => {
    expect(assessUpdate('1.1.0', [{ ...rel('v1.2.0'), draft: true }])).toBeNull();
    expect(assessUpdate('0.0.0-dev', [rel('v1.2.0')])).toBeNull();
    expect(assessUpdate('0.0.0', [rel('v1.2.0')])).toBeNull();
  });

  test('the answer is cached, and a failed fetch answers null', async () => {
    let calls = 0;
    const check = createUpdateCheck('1.1.0', async () => {
      calls += 1;
      return [rel('v1.2.0')];
    });
    expect((await check())?.latest).toBe('1.2.0');
    await check();
    expect(calls).toBe(1);
    const failing = createUpdateCheck('1.1.0', async () => {
      throw new Error('offline');
    });
    expect(await failing()).toBeNull();
  });
});
