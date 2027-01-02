import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { PlanLimitError } from '@homa/core';
import { repo, schema } from '@homa/db';
import { freshDb, testDatabaseUrl } from '@/testing';
import { limitsFor, requireFeature, requireRoom, setBilling, tierOf } from './gate';

describe.skipIf(!testDatabaseUrl)('plan gate', () => {
  let t: Awaited<ReturnType<typeof freshDb>>;
  beforeAll(async () => {
    t = await freshDb();
    await t.db.insert(schema.users).values(['ada', 'bob'].map((id) => ({ id, name: id, email: `${id}@x.test` })));
    setBilling(true);
  });
  afterAll(async () => {
    setBilling(false);
    await t.drop();
  });

  test('free is limited', async () => {
    expect((await tierOf(t.db, 'ada')).tier).toBe('free');
    await expect(requireFeature(t.db, 'ada', 'apiKeys')).rejects.toThrow(PlanLimitError);
    await requireRoom(t.db, 'ada', 'connections', 1);
    await expect(requireRoom(t.db, 'ada', 'connections', 2)).rejects.toThrow(PlanLimitError);
  });

  test('a family owner covers members', async () => {
    await repo.upsertSubscription(t.db, {
      userId: 'ada',
      source: 'grant',
      externalId: 'g1',
      tier: 'family',
      status: 'active',
      occurredAt: new Date(),
    });
    await t.db.insert(schema.familyMembers).values({ ownerId: 'ada', memberId: 'bob' });
    expect(await tierOf(t.db, 'bob')).toEqual({ tier: 'family', source: 'family' });
  });

  test('billing off unlocks everything', async () => {
    setBilling(false);
    expect((await limitsFor(t.db, 'nobody')).connections).toBeNull();
    setBilling(true);
  });
});
