// With a private directory, strangers can't see each other; any link makes both visible.
import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { repo } from '@homa/db';
import { sql } from 'drizzle-orm';
import { freshDb, testDatabaseUrl } from '@/testing';
import { listPeople, searchPeople } from './circles-service';
import { setPrivateDirectory } from './directory';

describe.skipIf(!testDatabaseUrl)('private directory', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  let n = 0;
  const person = async () => {
    const id = `dir-${++n}`;
    await t.db.execute(
      sql`insert into users (id, name, email, email_verified) values (${id}, ${id}, ${`${id}@example.com`}, true)`,
    );
    return id;
  };
  const sees = async (me: string) => (await repo.listPeople(t.db, me, true)).map((p) => p.id);
  const run = (q: ReturnType<typeof sql>) => t.db.execute(q);
  const calendar = async (owner: string) => (await repo.insertCalendar(t.db, owner, { name: 'c' })).id;
  const circle = async (owner: string, member: string) => {
    const id = crypto.randomUUID();
    await run(sql`insert into circles (id, owner_user_id, name, color, avatar_seed)
      values (${id}, ${owner}, 'x', '#000000', 's')`);
    await run(sql`insert into circle_members (circle_id, user_id) values (${id}, ${member})`);
  };
  const poll = async (organizer: string, participant: string) => {
    const id = crypto.randomUUID();
    await run(sql`insert into polls (id, organizer_user_id, title, duration_minutes, tz, status)
      values (${id}, ${organizer}, 'x', 30, 'UTC', 'draft')`);
    await run(sql`insert into poll_participants (poll_id, user_id) values (${id}, ${participant})`);
  };

  const links: [string, (a: string, b: string) => Promise<unknown>][] = [
    ['a circle', circle],
    [
      'a calendar grant',
      async (a, b) =>
        run(
          sql`insert into calendar_grants (calendar_id, grantee_user_id, level) values (${await calendar(a)}, ${b}, 'read')`,
        ),
    ],
    [
      'a person grant',
      (a, b) => run(sql`insert into person_grants (owner_id, grantee_id, level) values (${a}, ${b}, 'read')`),
    ],
    ['a follow', (a, b) => run(sql`insert into follows (follower_id, followee_id) values (${a}, ${b})`)],
    [
      'an invite',
      (a, b) =>
        run(
          sql`insert into invites (token_hash, created_by, used_by, expires_at) values (${a + b}, ${a}, ${b}, now())`,
        ),
    ],
    ['a poll', poll],
    ['a family', (a, b) => run(sql`insert into family_members (owner_id, member_id) values (${a}, ${b})`)],
  ];

  beforeAll(async () => {
    t = await freshDb();
  });
  afterAll(() => t?.drop());

  test.each(links)('%s shows each to the other, and nobody else', async (_, link) => {
    const [a, b, stranger] = [await person(), await person(), await person()];
    await link(a, b);
    expect(await sees(a)).toEqual([b]);
    expect(await sees(b)).toEqual([a]);
    expect(await sees(stranger)).toEqual([]);
  });

  test('the setting is what the people service follows', async () => {
    const a = await person();
    await person();
    setPrivateDirectory(true);
    try {
      expect(await listPeople(t.db, a)).toEqual([]);
      expect(await searchPeople(t.db, a, 'dir-')).toEqual([]);
    } finally {
      setPrivateDirectory(false);
    }
  });

  test('search finds a stranger by their exact email only; an open directory lists everyone', async () => {
    const [a, b] = [await person(), await person()];
    const search = async (q: string) => (await repo.searchPeople(t.db, a, q, 20, true)).map((p) => p.id);
    expect(await search(b)).toEqual([]);
    expect(await search('@example.com')).toEqual([]);
    expect(await search(`${b.toUpperCase()}@example.com`)).toEqual([b]);
    expect((await repo.listPeople(t.db, a)).length).toBe(n - 1);
  });
});
