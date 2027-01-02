// Family seats: the owner of a live Family plan invites up to four people by email. Membership
// grants the plan and nothing else: no calendar is shared.
import { createHash, randomBytes } from 'node:crypto';
import { ConflictError, FAMILY_SEATS, NotFoundError, PlanLimitError, UnavailableError } from '@homa/core';
import { type Db, type Executor, repo } from '@homa/db';
import type { EmailLanguage } from '@/email/layout';
import type { Mail } from '@/reminders';
import { familyEmail } from './family-email';

const INVITE_DAYS = 7;
const hash = (token: string): string => createHash('sha256').update(token).digest('hex');

export type FamilyMail = { send: (m: Mail) => Promise<void>; appUrl: string; language: EmailLanguage };
export type Family = {
  role: 'owner' | 'member' | null;
  owner: { name: string; email: string } | null;
  members: { id: string; name: string; email: string }[];
  invites: { id: string; email: string; expiresAt: string }[];
  seats: number;
};

const ownsFamily = async (db: Executor, userId: string): Promise<boolean> =>
  (await repo.listLive(db, [userId])).some((r) => r.tier === 'family');

export async function getFamily(db: Db, userId: string, now = new Date()): Promise<Family> {
  const none = { owner: null, members: [], invites: [], seats: FAMILY_SEATS };
  const ownerId = await repo.familyOwnerOf(db, userId);
  if (ownerId) {
    const owner = await repo.findBillingUser(db, ownerId);
    return { ...none, role: 'member', owner: owner ? { name: owner.name, email: owner.email } : null };
  }
  if (!(await ownsFamily(db, userId))) return { ...none, role: null };
  const invites = await repo.listFamilyInvites(db, userId, now);
  return {
    ...none,
    role: 'owner',
    members: await repo.listFamilyMembers(db, userId),
    invites: invites.map((i) => ({ id: i.id, email: i.email, expiresAt: i.expiresAt.toISOString() })),
  };
}

export async function invite(
  db: Db,
  userId: string,
  address: string,
  mail: FamilyMail | undefined,
  now = new Date(),
): Promise<void> {
  if (!mail) throw new UnavailableError('This Homa can’t send email, so it can’t send invites');
  const email = address.trim().toLowerCase();
  const token = randomBytes(32).toString('base64url');
  const owner = await db.transaction(async (tx) => {
    await repo.lockFamily(tx, userId);
    if (!(await ownsFamily(tx, userId))) throw new PlanLimitError('family', 'Inviting people needs the Family plan.');
    const user = await repo.findBillingUser(tx, userId);
    const members = await repo.listFamilyMembers(tx, userId);
    if (user?.email.toLowerCase() === email || members.some((m) => m.email.toLowerCase() === email))
      throw new ConflictError('They’re already in your family');
    const others = (await repo.listFamilyInvites(tx, userId, now)).filter((i) => i.email !== email);
    if (members.length + others.length >= FAMILY_SEATS - 1) throw new ConflictError('All the seats are taken');
    await repo.putFamilyInvite(
      tx,
      { ownerId: userId, email, tokenHash: hash(token), expiresAt: new Date(now.getTime() + INVITE_DAYS * 86_400_000) },
      now,
    );
    return user?.name ?? '';
  });
  await mail.send(familyEmail(mail.language, email, owner, `${mail.appUrl}/family/join?token=${token}`, mail.appUrl));
}

export async function revoke(db: Db, userId: string, inviteId: string): Promise<void> {
  if (!(await repo.deleteFamilyInvite(db, userId, inviteId))) throw new NotFoundError();
}

export async function join(db: Db, userId: string, token: string, now = new Date()): Promise<void> {
  await db.transaction(async (tx) => {
    const found = await repo.findFamilyInvite(tx, hash(token), now);
    if (!found) throw new NotFoundError();
    await repo.lockFamily(tx, found.ownerId);
    const user = await repo.findBillingUser(tx, userId);
    // Only for the invited address, and only once that address is proven. Anyone else learns nothing.
    if (!user?.emailVerified || user.email.toLowerCase() !== found.email) throw new NotFoundError();
    if (!(await ownsFamily(tx, found.ownerId))) throw new ConflictError('That Family plan has ended');
    if ((await repo.familyOwnerOf(tx, userId)) || (await repo.listLive(tx, [userId])).length)
      throw new ConflictError('You already have a plan');
    // Gone already means someone else used it between the read and the lock.
    if (!(await repo.deleteFamilyInvite(tx, found.ownerId, found.id))) throw new NotFoundError();
    await repo.addFamilyMember(tx, found.ownerId, userId);
  });
}

/** The owner removes a member; a member removes themself. */
export async function remove(db: Db, userId: string, memberId: string): Promise<void> {
  if (!(await repo.removeFamilyMember(db, userId, memberId))) throw new NotFoundError();
}
