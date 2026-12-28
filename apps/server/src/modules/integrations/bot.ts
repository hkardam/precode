import type { BotSettings } from '@cadence/contracts';
import { and, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { projects } from '../../db/schema.ts';
import { conflict } from '../../lib/errors.ts';
import { assertMaintains } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';

export async function updateBot(db: Db, actor: Actor, projectId: string, settings: BotSettings): Promise<void> {
  await assertMaintains(db, actor, projectId, 'change the bot');
  const { mode: botMode, remindHour, timeZone } = settings;
  await db.update(projects).set({ botMode, remindHour, timeZone }).where(eq(projects.id, projectId));
}

/** Messages nobody asked for: only in projects that want them. */
export async function maySpeakUp(db: Db, projectId: string): Promise<boolean> {
  const [found] = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.botMode, 'auto_remind')));
  return found !== undefined;
}

/** Projects the bot must not mention, not even when asked. */
export async function silentProjects(db: Db): Promise<Set<string>> {
  const found = await db.select({ id: projects.id }).from(projects).where(eq(projects.botMode, 'off'));
  return new Set(found.map(({ id }) => id));
}

/** Call it only for a project the person belongs to, because the answer names it. */
export async function assertBotOn(db: Db, project: { id: string; name: string }): Promise<void> {
  if ((await silentProjects(db)).has(project.id)) {
    throw conflict('bot_off', `The bot is turned off for ${project.name}. Use Cadence on the web instead.`);
  }
}
