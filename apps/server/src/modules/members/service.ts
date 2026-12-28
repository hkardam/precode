import type { addPersonSchema, AddPersonResult, Member, ProjectRole } from '@cadence/contracts';
import { and, asc, count, eq, ne, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { invites, projectMembers, projects, tasks, users } from '../../db/schema.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import { blockFromLinks } from '../boards/sharing.ts';
import { assertMaintains, findMember, projectOf } from '../projects/access.ts';
import { canManageRole, canReviewRole, canWorkRole, type Actor } from '../tasks/policy.ts';
import { createInvite } from './invites.ts';

export async function listMembers(db: Db, actor: Actor, projectId: string): Promise<Member[]> {
  const { member } = await projectOf(db, actor, projectId);
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: projectMembers.role,
      openTasks: count(tasks.number),
    })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .leftJoin(
      tasks,
      and(eq(tasks.projectId, projectMembers.projectId), eq(tasks.assigneeId, users.id), ne(tasks.status, 'done')),
    )
    .where(eq(projectMembers.projectId, projectId))
    .groupBy(users.id, projectMembers.role)
    .orderBy(asc(users.name));
  const seesAddresses = canManageRole(member.role);
  return rows.map((row) => ({
    ...row,
    email: seesAddresses ? row.email : null,
    can: { write: canWorkRole(row.role), review: canReviewRole(row.role) },
  }));
}

/** Changes to who is in a project happen one at a time, so two maintainers can't demote each other at once. */
function changePeople<T>(
  db: Db,
  projectId: string,
  change: (tx: Db) => Promise<T>,
): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update');
    return change(tx);
  });
}

export function addPerson(
  db: Db,
  actor: Actor,
  projectId: string,
  { email, role }: z.output<typeof addPersonSchema>,
  webOrigin: string,
): Promise<AddPersonResult> {
  return changePeople(db, projectId, async (tx) => {
    await assertMaintains(tx, actor, projectId, 'add people');
    const [user] = await tx
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(sql`lower(${users.email}) = ${email}`);
    if (user && (await findMember(tx, projectId, user.id))) {
      throw conflict('already_member', `${user.name} is already in this project.`);
    }
    if (user && (await workTogether(tx, actor.id, user.id))) {
      await tx.insert(projectMembers).values({ projectId, userId: user.id, role });
      await tx.delete(invites).where(and(eq(invites.projectId, projectId), eq(invites.email, email)));
      return { outcome: 'added', name: user.name };
    }
    // Says the same whether or not the address has an account, so it can't be used to find out who does.
    const { invite, secret } = await createInvite(tx, actor, projectId, email, role);
    return { outcome: 'invited', invite, url: `${webOrigin}/join/${secret}` };
  });
}

async function workTogether(db: Db, a: string, b: string): Promise<boolean> {
  const other = alias(projectMembers, 'other');
  const [shared] = await db
    .select({ projectId: other.projectId })
    .from(projectMembers)
    .innerJoin(other, eq(other.projectId, projectMembers.projectId))
    .where(and(eq(projectMembers.userId, a), eq(other.userId, b)))
    .limit(1);
  return shared !== undefined;
}

export function updateMember(
  db: Db,
  actor: Actor,
  projectId: string,
  userId: string,
  role: ProjectRole,
): Promise<void> {
  return changePeople(db, projectId, async (tx) => {
    await assertMaintains(tx, actor, projectId, 'change roles');
    const person = await findMember(tx, projectId, userId);
    if (!person) throw notFound('Person');
    if (person.role === role) return;
    if (canManageRole(person.role)) await stepDown(tx, projectId, userId);
    await tx.update(projectMembers).set({ role }).where(isPerson(projectId, userId));
  });
}

/** Maintainers can remove anyone. Everyone else can only leave. */
export function removeMember(db: Db, actor: Actor, projectId: string, userId: string): Promise<void> {
  return changePeople(db, projectId, async (tx) => {
    if (userId === actor.id) await projectOf(tx, actor, projectId);
    else await assertMaintains(tx, actor, projectId, 'remove people');
    const person = await findMember(tx, projectId, userId);
    if (!person) throw notFound('Person');
    if (canManageRole(person.role)) await stepDown(tx, projectId, userId);
    await tx.delete(projectMembers).where(isPerson(projectId, userId));
    // They may know the links of its whiteboards.
    await blockFromLinks(tx, projectId, userId);
  });
}

const isPerson = (projectId: string, userId: string) =>
  and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId));

/** Runs before a maintainer loses that role. Their open invitations go too, so none can be used to get back in. */
async function stepDown(tx: Db, projectId: string, userId: string): Promise<void> {
  const [other] = await tx
    .select({ userId: projectMembers.userId })
    .from(projectMembers)
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        eq(projectMembers.role, 'maintainer'),
        ne(projectMembers.userId, userId),
      ),
    )
    .limit(1);
  if (!other) {
    throw conflict('last_maintainer', 'A project needs a maintainer. Make someone else a maintainer first.');
  }
  await tx.delete(invites).where(and(eq(invites.projectId, projectId), eq(invites.invitedById, userId)));
}
