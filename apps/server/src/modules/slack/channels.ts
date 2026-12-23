import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { projects, slackChannels } from '../../db/schema.ts';
import { forbidden, invalid } from '../../lib/errors.ts';
import { canReviewRole, type Actor } from '../tasks/policy.ts';

function assertMayLink(actor: Actor) {
  if (!canReviewRole(actor.role)) throw forbidden('Only admins and leads can choose which channel gets updates.');
}

/** Sends a project's updates to a channel. `announce` runs first, so a channel the bot can't post in is never saved. */
export async function linkChannel(
  db: Db,
  actor: Actor,
  channelId: string,
  projectName: string,
  announce: (project: { name: string }) => Promise<void>,
): Promise<void> {
  assertMayLink(actor);
  const all = await db.select({ id: projects.id, name: projects.name }).from(projects);
  const project = all.find(({ name }) => name.toLowerCase() === projectName.toLowerCase());
  if (!project) {
    const names = all.map(({ name }) => name).sort();
    throw invalid(
      `${projectName ? `There is no project called “${projectName}”.` : 'Name the project to link.'} Projects: ${names.join(', ') || 'none yet'}.`,
    );
  }
  await announce(project);
  await db
    .insert(slackChannels)
    .values({ projectId: project.id, channelId })
    .onConflictDoUpdate({ target: slackChannels.projectId, set: { channelId } });
}

/** Returns the names of the projects that no longer post here. */
export async function unlinkChannel(db: Db, actor: Actor, channelId: string): Promise<string[]> {
  assertMayLink(actor);
  const removed = await db
    .delete(slackChannels)
    .where(eq(slackChannels.channelId, channelId))
    .returning({ projectId: slackChannels.projectId });
  const all = await db.select({ id: projects.id, name: projects.name }).from(projects);
  return all.filter(({ id }) => removed.some(({ projectId }) => projectId === id)).map(({ name }) => name);
}

export async function channelOf(db: Db, projectId: string): Promise<string | undefined> {
  const [found] = await db.select().from(slackChannels).where(eq(slackChannels.projectId, projectId));
  return found?.channelId;
}

/** The project to suggest in a channel. None when several share it. */
export async function projectIn(db: Db, channelId: string): Promise<string | undefined> {
  const found = await db.select().from(slackChannels).where(eq(slackChannels.channelId, channelId));
  return found.length === 1 ? found[0]?.projectId : undefined;
}
