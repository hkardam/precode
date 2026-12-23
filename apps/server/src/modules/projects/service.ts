import type { createProjectSchema, Project } from '@precode/contracts';
import { asc, count } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { projects, tasks } from '../../db/schema.ts';
import { conflict, forbidden } from '../../lib/errors.ts';
import { canReviewRole, type Actor } from '../tasks/policy.ts';

export async function listProjects(db: Db): Promise<Project[]> {
  const rows = await db.select().from(projects).orderBy(asc(projects.name));
  const counts = await db
    .select({ projectId: tasks.projectId, status: tasks.status, total: count() })
    .from(tasks)
    .groupBy(tasks.projectId, tasks.status);
  return rows.map(({ createdAt: _, ...project }) => ({
    ...project,
    taskCounts: Object.fromEntries(
      counts.filter((c) => c.projectId === project.id).map((c) => [c.status, c.total]),
    ),
  }));
}

export async function createProject(
  db: Db,
  actor: Actor,
  input: z.output<typeof createProjectSchema>,
): Promise<Project> {
  if (!canReviewRole(actor.role)) throw forbidden('Only admins and leads can create projects.');
  const [created] = await db
    .insert(projects)
    .values({ ...input, repos: [...new Set(input.repos)] })
    .onConflictDoNothing({ target: projects.name })
    .returning();
  if (!created) throw conflict('name_taken', `There is already a project called “${input.name}”.`);
  const { createdAt: _, ...project } = created;
  return { ...project, taskCounts: {} };
}
