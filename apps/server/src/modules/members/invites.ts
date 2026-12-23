import type { Invite, InvitePreview, ProjectRole } from '@cadence/contracts';
import { and, asc, eq, gt } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { invites, projectMembers, projects, users } from '../../db/schema.ts';
import { AppError, forbidden, notFound } from '../../lib/errors.ts';
import { hashToken, newSecret } from '../auth/secrets.ts';
import { assertMaintains } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';

const validDays = 14;

const toInvite = (row: typeof invites.$inferSelect, by: { id: string; name: string }): Invite => ({
  id: row.id,
  email: row.email,
  role: row.role,
  invitedBy: { id: by.id, name: by.name },
  expiresAt: row.expiresAt.toISOString(),
});

/** Inviting the same address again replaces the earlier link, so only the latest one works. */
export async function createInvite(tx: Db, actor: Actor, projectId: string, email: string, role: ProjectRole) {
  const secret = newSecret();
  const values = {
    tokenHash: hashToken(secret),
    role,
    invitedById: actor.id,
    expiresAt: new Date(Date.now() + validDays * 24 * 60 * 60 * 1000),
  };
  const [row] = await tx
    .insert(invites)
    .values({ projectId, email, ...values })
    .onConflictDoUpdate({ target: [invites.projectId, invites.email], set: values })
    .returning();
  if (!row) throw new Error('The invitation was not created');
  return { invite: toInvite(row, actor), secret };
}

export async function listInvites(db: Db, actor: Actor, projectId: string): Promise<Invite[]> {
  await assertMaintains(db, actor, projectId, 'see invitations');
  const rows = await db
    .select({ invite: invites, by: { id: users.id, name: users.name } })
    .from(invites)
    .innerJoin(users, eq(users.id, invites.invitedById))
    .where(and(eq(invites.projectId, projectId), gt(invites.expiresAt, new Date())))
    .orderBy(asc(invites.email));
  return rows.map(({ invite, by }) => toInvite(invite, by));
}

export async function revokeInvite(db: Db, actor: Actor, projectId: string, id: string): Promise<void> {
  await assertMaintains(db, actor, projectId, 'cancel invitations');
  const removed = await db
    .delete(invites)
    .where(and(eq(invites.id, id), eq(invites.projectId, projectId)))
    .returning({ id: invites.id });
  if (!removed.length) throw notFound('Invitation');
}

const isUsable = (secret: string) => and(eq(invites.tokenHash, hashToken(secret)), gt(invites.expiresAt, new Date()));
const unusable = () =>
  new AppError(404, 'invite_gone', 'This invitation no longer works. Ask whoever sent it for a new link.');

export async function previewInvite(db: Db, secret: string): Promise<InvitePreview> {
  const [found] = await db
    .select({
      email: invites.email,
      role: invites.role,
      invitedBy: { id: users.id, name: users.name },
      projectName: projects.name,
    })
    .from(invites)
    .innerJoin(users, eq(users.id, invites.invitedById))
    .innerJoin(projects, eq(projects.id, invites.projectId))
    .where(isUsable(secret));
  if (!found) throw unusable();
  return found;
}

/** Each link works once, and only for the address it was made for. */
export function acceptInvite(db: Db, actor: Actor, secret: string): Promise<{ projectId: string }> {
  return db.transaction(async (tx) => {
    const [invite] = await tx.select().from(invites).where(isUsable(secret)).for('update');
    if (!invite) throw unusable();
    if (invite.email !== actor.email.toLowerCase()) {
      throw forbidden(`This invitation is for ${invite.email}. Sign in with that address to accept it.`);
    }
    await tx
      .insert(projectMembers)
      .values({ projectId: invite.projectId, userId: actor.id, role: invite.role })
      .onConflictDoNothing();
    await tx.delete(invites).where(eq(invites.id, invite.id));
    return { projectId: invite.projectId };
  });
}
