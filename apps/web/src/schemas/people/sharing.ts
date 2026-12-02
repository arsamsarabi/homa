// Per-person sharing levels and followers, as the API returns them.
import { z } from 'zod';

const NamedPerson = z.object({ id: z.string(), name: z.string() });

export const PersonLevelSchema = z.enum(['none', 'freebusy', 'read']);
export type PersonLevel = z.infer<typeof PersonLevelSchema>;
export const PERSON_LEVELS: readonly PersonLevel[] = PersonLevelSchema.options;

export const PersonGrantSchema = z.object({ person: NamedPerson, level: PersonLevelSchema });
export type PersonGrant = z.infer<typeof PersonGrantSchema>;
export const PersonGrantListSchema = z.array(PersonGrantSchema);

export const FollowerSchema = z.object({
  person: NamedPerson,
  level: z.enum(['none', 'freebusy', 'read', 'edit']),
  createdAt: z.string(),
});
export type Follower = z.infer<typeof FollowerSchema>;
export const FollowerListSchema = z.array(FollowerSchema);

export const FollowSchema = z.object({ person: NamedPerson, hasFeed: z.boolean(), createdAt: z.string() });
export type Follow = z.infer<typeof FollowSchema>;
export const FollowListSchema = z.array(FollowSchema);

export const FeedLinkSchema = z.object({ url: z.string() });
