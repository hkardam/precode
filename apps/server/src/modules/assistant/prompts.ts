import type { ProjectPrompts } from '@cadence/contracts';
import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { projectPrompts } from '../../db/schema.ts';
import { assertMaintains } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';

/** For Cadence itself, which follows them whoever asks. People go through getPrompts. */
export async function findPrompts(db: Db, projectId: string): Promise<ProjectPrompts> {
  const [saved] = await db.select().from(projectPrompts).where(eq(projectPrompts.projectId, projectId));
  return { personality: saved?.personality ?? '', replies: saved?.replies ?? '', protocol: saved?.protocol ?? '' };
}

export async function getPrompts(db: Db, actor: Actor, projectId: string): Promise<ProjectPrompts> {
  await assertMaintains(db, actor, projectId, 'see the Cadence settings');
  return findPrompts(db, projectId);
}

export async function updatePrompts(
  db: Db,
  actor: Actor,
  projectId: string,
  prompts: ProjectPrompts,
): Promise<ProjectPrompts> {
  await assertMaintains(db, actor, projectId, 'change the Cadence settings');
  await db
    .insert(projectPrompts)
    .values({ projectId, ...prompts })
    .onConflictDoUpdate({ target: projectPrompts.projectId, set: prompts });
  return prompts;
}
