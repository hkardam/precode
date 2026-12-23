import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { projectMembers, projects, users } from '../../db/schema.ts';
import { forbidden, notFound } from '../../lib/errors.ts';
import { canManageRole, type Actor, type ProjectActor } from '../tasks/policy.ts';

/** The project and the actor's role in it. To someone who doesn't belong to it, it does not exist. */
export async function projectOf(db: Db, actor: Actor, projectId: string) {
  const [found] = await db
    .select({ project: projects, role: projectMembers.role })
    .from(projects)
    .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
    .where(and(eq(projects.id, projectId), eq(projectMembers.userId, actor.id)));
  if (!found) throw notFound('Project');
  return { project: found.project, member: { ...actor, role: found.role } satisfies ProjectActor };
}

export async function assertMaintains(db: Db, actor: Actor, projectId: string, action: string): Promise<void> {
  const { member } = await projectOf(db, actor, projectId);
  if (!canManageRole(member.role)) throw forbidden(`Only maintainers can ${action}.`);
}

export async function findMember(db: Db, projectId: string, userId: string): Promise<ProjectActor | undefined> {
  const [member] = await db
    .select({ id: users.id, name: users.name, email: users.email, role: projectMembers.role })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, projectId), eq(projectMembers.userId, userId)));
  return member;
}
