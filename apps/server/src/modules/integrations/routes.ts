import {
  addChannelSchema,
  addTrackerSchema,
  botSettingsSchema,
  importIssuesSchema,
  type Integrations,
} from '@cadence/contracts';
import { asc, eq } from 'drizzle-orm';
import { Hono, type Context } from 'hono';
import type { Db } from '../../db/client.ts';
import { calendars, channels, slackChannels, trackers, users } from '../../db/schema.ts';
import { AppError } from '../../lib/errors.ts';
import { idFrom, projectIdFrom, readBody, type AppEnv } from '../../lib/http.ts';
import type { Send } from '../../lib/outbound.ts';
import type { Sealer } from '../../lib/seal.ts';
import { assertMaintains, projectOf } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';
import { updateBot } from './bot.ts';
import { calendarApprovalUrl, disconnectCalendar, finishConnecting, projectFromState } from './calendar.ts';
import { addChannel, removeChannel } from './channels.ts';
import type { Google } from './google.ts';
import { addTracker, importIssues, removeTracker } from './trackers.ts';

export interface IntegrationOptions {
  sealer: Sealer;
  send: Send;
  google: Google | null;
  gitlabUrl: string;
  hasSlackApp: boolean;
}

async function getIntegrations(
  db: Db,
  { google, hasSlackApp }: IntegrationOptions,
  actor: Actor,
  projectId: string,
): Promise<Integrations> {
  await assertMaintains(db, actor, projectId, 'see integrations');
  const { project } = await projectOf(db, actor, projectId);
  const [channelRows, trackerRows, [calendar], [slackChannel]] = await Promise.all([
    db
      .select({ id: channels.id, kind: channels.kind, name: channels.name })
      .from(channels)
      .where(eq(channels.projectId, projectId))
      .orderBy(asc(channels.createdAt)),
    db.select().from(trackers).where(eq(trackers.projectId, projectId)).orderBy(asc(trackers.createdAt)),
    db
      .select({ calendar: calendars, connectedBy: { id: users.id, name: users.name } })
      .from(calendars)
      .innerJoin(users, eq(users.id, calendars.connectedById))
      .where(eq(calendars.projectId, projectId)),
    db.select().from(slackChannels).where(eq(slackChannels.projectId, projectId)),
  ]);
  return {
    bot: { mode: project.botMode, remindHour: project.remindHour, timeZone: project.timeZone },
    channels: channelRows,
    slackApp: { isAvailable: hasSlackApp, hasChannel: slackChannel !== undefined },
    calendar: {
      isAvailable: google !== null,
      connection: calendar
        ? {
            connectedBy: calendar.connectedBy,
            connectedAt: calendar.calendar.createdAt.toISOString(),
            syncedAt: calendar.calendar.syncedAt?.toISOString() ?? null,
            problem: calendar.calendar.problem,
          }
        : null,
    },
    trackers: trackerRows.map(({ id, provider, path, tokenSealed, importedAt }) => ({
      id,
      provider,
      path,
      hasToken: tokenSealed !== null,
      importedAt: importedAt?.toISOString() ?? null,
    })),
  };
}

/** Mounted under /projects/:projectId. Every change answers with the new state. */
export function integrationRoutes(db: Db, options: IntegrationOptions) {
  const all = { db, ...options };
  const reply = async (c: Context<AppEnv>, projectId: string) =>
    c.json(await getIntegrations(db, options, c.var.actor, projectId));

  return new Hono<AppEnv>()
    .get('/integrations', (c) => reply(c, projectIdFrom(c)))
    .put('/bot', async (c) => {
      await updateBot(db, c.var.actor, projectIdFrom(c), await readBody(c, botSettingsSchema));
      return reply(c, projectIdFrom(c));
    })
    .post('/channels', async (c) => {
      await addChannel(all, c.var.actor, projectIdFrom(c), await readBody(c, addChannelSchema));
      return reply(c, projectIdFrom(c));
    })
    .delete('/channels/:id', async (c) => {
      await removeChannel(db, c.var.actor, projectIdFrom(c), idFrom(c.req.param('id'), 'Channel'));
      return reply(c, projectIdFrom(c));
    })
    .delete('/slack-app', async (c) => {
      const projectId = projectIdFrom(c);
      await assertMaintains(db, c.var.actor, projectId, 'disconnect channels');
      await db.delete(slackChannels).where(eq(slackChannels.projectId, projectId));
      return reply(c, projectId);
    })
    .post('/calendar', async (c) => c.json({ url: await calendarApprovalUrl(all, c.var.actor, projectIdFrom(c)) }))
    .delete('/calendar', async (c) => {
      await disconnectCalendar(db, c.var.actor, projectIdFrom(c));
      return reply(c, projectIdFrom(c));
    })
    .post('/trackers', async (c) => {
      await addTracker(all, c.var.actor, projectIdFrom(c), await readBody(c, addTrackerSchema));
      return reply(c, projectIdFrom(c));
    })
    .delete('/trackers/:id', async (c) => {
      await removeTracker(db, c.var.actor, projectIdFrom(c), idFrom(c.req.param('id'), 'Issue tracker'));
      return reply(c, projectIdFrom(c));
    })
    .post('/trackers/:id/import', async (c) => {
      const id = idFrom(c.req.param('id'), 'Issue tracker');
      return c.json(await importIssues(all, c.var.actor, projectIdFrom(c), id, await readBody(c, importIssuesSchema)));
    });
}

export const googleCallbackPath = '/api/google/callback';

/** Where Google sends the browser back to. Always ends on a page, never on an error in JSON. */
export function googleRoutes(
  db: Db,
  options: IntegrationOptions,
  { webOrigin, logError }: { webOrigin: string; logError: (error: unknown) => void },
) {
  const all = { db, ...options };
  return new Hono<AppEnv>().get('/callback', async (c) => {
    let page = '/projects';
    let outcome: 'connected' | 'denied' | 'failed' = 'failed';
    try {
      const projectId = projectFromState(all, c.var.actor, c.req.query('state') ?? '');
      page = `/projects/${projectId}/integrations`;
      const code = c.req.query('code');
      outcome = code && (await finishConnecting(all, c.var.actor, projectId, code)) ? 'connected' : 'denied';
    } catch (error) {
      if (!(error instanceof AppError)) logError(error);
    }
    return c.redirect(`${webOrigin}${page}?calendar=${outcome}`);
  });
}
