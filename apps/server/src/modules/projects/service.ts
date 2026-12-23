import type { createProjectSchema, Project, ProjectRole } from '@cadence/contracts';
import { and, asc, count, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { projectMembers, projects, tasks, users } from '../../db/schema.ts';
import { conflict } from '../../lib/errors.ts';
import { canManageRole, canWorkRole, type Actor } from '../tasks/policy.ts';

const toProject = (
  { id, name, client, description, repos }: typeof projects.$inferSelect,
  role: ProjectRole,
  taskCounts: Project['taskCounts'],
): Project => ({
  id,
  name,
  client,
  description,
  repos,
  taskCounts,
  role,
  can: { manage: canManageRole(role), createTasks: canWorkRole(role) },
});

/** The projects someone belongs to. */
export async function listProjects(db: Db, actor: Actor): Promise<Project[]> {
  const isMember = eq(projectMembers.userId, actor.id);
  const rows = await db
    .select({ project: projects, role: projectMembers.role })
    .from(projects)
    .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
    .where(isMember)
    .orderBy(asc(projects.name), asc(projects.createdAt));
  const counts = await db
    .select({ projectId: tasks.projectId, status: tasks.status, total: count() })
    .from(tasks)
    .innerJoin(projectMembers, eq(projectMembers.projectId, tasks.projectId))
    .where(isMember)
    .groupBy(tasks.projectId, tasks.status);
  return rows.map(({ project, role }) =>
    toProject(
      project,
      role,
      Object.fromEntries(counts.filter((c) => c.projectId === project.id).map((c) => [c.status, c.total])),
    ),
  );
}

/** Anyone can start a project. Whoever does becomes its first maintainer. */
export function createProject(db: Db, actor: Actor, input: z.output<typeof createProjectSchema>): Promise<Project> {
  return db.transaction(async (tx) => {
    // Held so that pressing the button twice can't create the project twice.
    await tx.select({ id: users.id }).from(users).where(eq(users.id, actor.id)).for('update');
    const [sameName] = await tx
      .select({ id: projects.id })
      .from(projects)
      .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
      .where(and(eq(projectMembers.userId, actor.id), sql`lower(${projects.name}) = lower(${input.name})`))
      .limit(1);
    if (sameName) throw conflict('name_taken', `You already have a project called “${input.name}”.`);

    const [project] = await tx
      .insert(projects)
      .values({ ...input, repos: [...new Set(input.repos)] })
      .returning();
    if (!project) throw new Error('The project was not created');
    await tx.insert(projectMembers).values({ projectId: project.id, userId: actor.id, role: 'maintainer' });
    return toProject(project, 'maintainer', {});
  });
}
