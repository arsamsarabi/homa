// Request and response schemas for following people and listing followers (7g).
import { z } from '@hono/zod-openapi';

export const PersonId = z.object({ personId: z.string().min(1).max(200) });

const FollowPerson = z.object({ id: z.string(), name: z.string() });

export const Follow = z
  .object({
    person: FollowPerson,
    hasFeed: z.boolean().openapi({ description: 'A private feed link exists for this follow' }),
    createdAt: z.iso.datetime(),
  })
  .openapi('Follow', { description: 'A person you follow' });

export const Follower = z
  .object({
    person: FollowPerson,
    level: z.enum(['none', 'freebusy', 'read', 'edit']).openapi({
      description: 'Their effective level: the highest across your calendars, none when they see none',
    }),
    createdAt: z.iso.datetime(),
  })
  .openapi('Follower', { description: 'A person who follows you' });

export const FeedLink = z
  .object({ url: z.string().openapi({ description: 'The private feed URL; shown once, only its hash is kept' }) })
  .openapi('FeedLink', { description: "A private ICS link to a followed person's calendars" });
