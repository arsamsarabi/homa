// Paid plans (only used when HOMA_BILLING=true): subscriptions and family seats.
import { boolean, index, pgTable, primaryKey, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { users } from './auth';

export const subscriptions = pgTable(
  'subscriptions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    source: text('source', { enum: ['paddle', 'revenuecat', 'grant'] }).notNull(),
    /** Paddle subscription id, or `<userId>:<entitlement>` for RevenueCat. */
    externalId: text('external_id').notNull(),
    customerId: text('customer_id'),
    tier: text('tier', { enum: ['pro', 'family'] }).notNull(),
    status: text('status', { enum: ['active', 'past_due', 'ended'] }).notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true }),
    cancelAtPeriodEnd: boolean('cancel_at_period_end').notNull().default(false),
    trial: boolean('trial').notNull().default(false),
    /** The provider's event time: older events never overwrite newer ones. */
    occurredAt: timestamp('occurred_at', { withTimezone: true }).notNull(),
  },
  (t) => [
    uniqueIndex('subscriptions_source_external_idx').on(t.source, t.externalId),
    index('subscriptions_user_idx').on(t.userId),
  ],
);

export const familyMembers = pgTable(
  'family_members',
  {
    ownerId: text('owner_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    memberId: text('member_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    joinedAt: timestamp('joined_at', { withTimezone: true }).notNull().defaultNow(),
  },
  // One family per member.
  (t) => [primaryKey({ columns: [t.memberId] }), index('family_members_owner_idx').on(t.ownerId)],
);

export const familyInvites = pgTable('family_invites', {
  id: uuid('id').primaryKey().defaultRandom(),
  ownerId: text('owner_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
});
