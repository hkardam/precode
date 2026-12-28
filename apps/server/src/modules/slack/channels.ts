import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { slackChannels } from '../../db/schema.ts';
import { forbidden, invalid } from '../../lib/errors.ts';
import { assertBotOn } from '../integrations/bot.ts';
import { listProjects } from '../projects/service.ts';
import type { Actor } from '../tasks/policy.ts';

/** Sends a project's updates to a channel. `announce` runs first, so a channel the bot can't post in is never saved. */
export async function linkChannel(
  db: Db,
  actor: Actor,
  channelId: string,
  projectName: string,
  announce: (project: { name: string }) => Promise<void>,
): Promise<void> {
  const all = await listProjects(db, actor);
  const named = all.filter(({ name }) => name.toLowerCase() === projectName.toLowerCase());
  if (!named.length) {
    throw invalid(
      `${projectName ? `You have no project called “${projectName}”.` : 'Name the project to link.'} Your projects: ${all.map(({ name }) => name).join(', ') || 'none yet'}.`,
    );
  }
  const [project, another] = named.filter(({ can }) => can.manage);
  if (!project) throw forbidden(`Only maintainers of ${named[0]!.name} can choose which channel gets its updates.`);
  // Names are only unique per person, and guessing could post one client's work in another client's channel.
  if (another) throw invalid(`You maintain several projects called “${project.name}”, so I can’t tell which one to link.`);
  await assertBotOn(db, project);
  await announce(project);
  await db
    .insert(slackChannels)
    .values({ projectId: project.id, channelId })
    .onConflictDoUpdate({ target: slackChannels.projectId, set: { channelId } });
}

/** Returns the names of the projects that no longer post here. Projects the actor doesn't maintain stay linked. */
export async function unlinkChannel(db: Db, actor: Actor, channelId: string): Promise<string[]> {
  const linked = await projectsIn(db, channelId);
  const mine = (await listProjects(db, actor)).filter(({ id }) => linked.includes(id));
  const removable = mine.filter(({ can }) => can.manage);
  if (mine.length && !removable.length) throw forbidden('Only a project’s maintainers can stop its updates.');
  if (!removable.length) return [];
  await db.delete(slackChannels).where(
    and(
      eq(slackChannels.channelId, channelId),
      inArray(
        slackChannels.projectId,
        removable.map(({ id }) => id),
      ),
    ),
  );
  return removable.map(({ name }) => name);
}

export async function channelOf(db: Db, projectId: string): Promise<string | undefined> {
  const [found] = await db.select().from(slackChannels).where(eq(slackChannels.projectId, projectId));
  return found?.channelId;
}

/** The ids of every project that posts in a channel. */
export async function projectsIn(db: Db, channelId: string): Promise<string[]> {
  const found = await db.select().from(slackChannels).where(eq(slackChannels.channelId, channelId));
  return found.map(({ projectId }) => projectId);
}
