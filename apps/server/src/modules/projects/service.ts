import type { confirmProjectSchema, createProjectSchema, Project, ProjectRole, updateProjectSchema } from '@cadence/contracts';
import { and, asc, count, eq, ne, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { projectMembers, projects, tasks, users } from '../../db/schema.ts';
import { conflict, invalid } from '../../lib/errors.ts';
import { assertMaintains, projectOf } from './access.ts';
import { canManageRole, canWorkRole, type Actor } from '../tasks/policy.ts';

const toProject = (
  { id, name, client, description, repos, tags, isCadenceOn, checksPlanChanges }: typeof projects.$inferSelect,
  role: ProjectRole,
  taskCounts: Project['taskCounts'],
): Project => ({
  id,
  name,
  client,
  description,
  repos,
  tags,
  isCadenceOn,
  checksPlanChanges,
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
    await checkName(tx, actor, input.name);

    const [project] = await tx
      .insert(projects)
      .values({ ...input, repos: [...new Set(input.repos)] })
      .returning();
    if (!project) throw new Error('The project was not created');
    await tx.insert(projectMembers).values({ projectId: project.id, userId: actor.id, role: 'maintainer' });
    return toProject(project, 'maintainer', {});
  });
}

/** Names are unique among one person's projects, so they can tell them apart. */
async function checkName(tx: Db, actor: Actor, name: string, exceptId?: string): Promise<void> {
  const [sameName] = await tx
    .select({ id: projects.id })
    .from(projects)
    .innerJoin(projectMembers, eq(projectMembers.projectId, projects.id))
    .where(
      and(
        eq(projectMembers.userId, actor.id),
        sql`lower(${projects.name}) = lower(${name})`,
        exceptId ? ne(projects.id, exceptId) : undefined,
      ),
    )
    .limit(1);
  if (sameName) throw conflict('name_taken', `You already have a project called “${name}”.`);
}

export function updateProject(
  db: Db,
  actor: Actor,
  projectId: string,
  input: z.output<typeof updateProjectSchema>,
): Promise<void> {
  return db.transaction(async (tx) => {
    await assertMaintains(tx, actor, projectId, 'change project settings');
    if (input.name) await checkName(tx, actor, input.name, projectId);
    if (!Object.keys(input).length) return;
    const repos = input.repos && [...new Set(input.repos)];
    await tx
      .update(projects)
      .set({ ...input, ...(repos && { repos }) })
      .where(eq(projects.id, projectId));
  });
}

type Confirmation = z.output<typeof confirmProjectSchema>;

/** Checks that a maintainer meant this very project, and holds it so that nothing is added in the meantime. */
async function confirmRemoval(tx: Db, actor: Actor, projectId: string, { confirmName }: Confirmation, action: string) {
  await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update');
  await assertMaintains(tx, actor, projectId, action);
  const { project } = await projectOf(tx, actor, projectId);
  if (confirmName.trim() !== project.name) throw invalid('Type the project’s name exactly as shown to confirm.');
}

/** Deletes the tasks with everything in them: solutions, notes, comments and activity. */
export function removeAllTasks(db: Db, actor: Actor, projectId: string, confirmation: Confirmation): Promise<number> {
  return db.transaction(async (tx) => {
    await confirmRemoval(tx, actor, projectId, confirmation, 'remove all issues');
    const removed = await tx.delete(tasks).where(eq(tasks.projectId, projectId)).returning({ number: tasks.number });
    return removed.length;
  });
}

export function deleteProject(db: Db, actor: Actor, projectId: string, confirmation: Confirmation): Promise<void> {
  return db.transaction(async (tx) => {
    await confirmRemoval(tx, actor, projectId, confirmation, 'delete the project');
    await tx.delete(tasks).where(eq(tasks.projectId, projectId));
    await tx.delete(projects).where(eq(projects.id, projectId));
  });
}
