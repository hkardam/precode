import { taskKey } from '@cadence/contracts';
import { and, eq, isNotNull, isNull, ne } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { calendarEvents, calendars, projects, tasks, users } from '../../db/schema.ts';
import { conflict, forbidden, invalid } from '../../lib/errors.ts';
import type { Sealer } from '../../lib/seal.ts';
import { assertMaintains, projectOf } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';
import { CalendarGone, type CalendarEvent, type Google } from './google.ts';

const tokenPurpose = 'google-token';
const statePurpose = 'google-state';
const stateSchema = z.object({ projectId: z.uuid(), userId: z.uuid(), expires: z.number() });

export interface CalendarOptions {
  db: Db;
  sealer: Sealer;
  /** Null when the server has no Google credentials. */
  google: Google | null;
}

/** Starts connecting. The person approves on Google's page, which sends them back with a code. */
export async function calendarApprovalUrl(
  { db, sealer, google }: CalendarOptions,
  actor: Actor,
  projectId: string,
): Promise<string> {
  await assertMaintains(db, actor, projectId, 'connect a calendar');
  if (!google) throw conflict('not_set_up', 'Google Calendar is not set up on this server yet.');
  const state = { projectId, userId: actor.id, expires: Date.now() + 15 * 60_000 };
  return google.approvalUrl(sealer.seal(JSON.stringify(state), statePurpose));
}

/** The project a returning browser was connecting. The state proves the same person started it here. */
export function projectFromState({ sealer }: CalendarOptions, actor: Actor, sealed: string): string {
  let state: z.output<typeof stateSchema>;
  try {
    state = stateSchema.parse(JSON.parse(sealer.open(sealed, statePurpose)));
  } catch {
    throw invalid('This Google link is not valid. Start again from the project.');
  }
  if (state.userId !== actor.id) throw forbidden('Someone else started connecting this calendar.');
  if (state.expires < Date.now()) throw invalid('This took too long. Start again from the project.');
  return state.projectId;
}

/** False when the person did not give access to calendars. */
export async function finishConnecting(
  { db, sealer, google }: CalendarOptions,
  actor: Actor,
  projectId: string,
  code: string,
): Promise<boolean> {
  await assertMaintains(db, actor, projectId, 'connect a calendar');
  const { project } = await projectOf(db, actor, projectId);
  const access = await google?.exchange(code);
  if (!google || !access) return false;

  // Connecting again keeps the calendar people already added, if this account can still reach it.
  const [previous] = await db.select().from(calendars).where(eq(calendars.projectId, projectId));
  const canKeep = previous && (await google.calendarExists(access.accessToken, previous.calendarId));
  const calendarId = canKeep
    ? previous.calendarId
    : await google.createCalendar(access.accessToken, `${project.name} · Cadence`, project.timeZone);

  await db.transaction(async (tx) => {
    const values = {
      connectedById: actor.id,
      calendarId,
      refreshTokenSealed: sealer.seal(access.refreshToken, tokenPurpose),
      problem: null,
    };
    await tx
      .insert(calendars)
      .values({ projectId, ...values })
      .onConflictDoUpdate({ target: calendars.projectId, set: { ...values, createdAt: new Date() } });
    if (!canKeep) await tx.delete(calendarEvents).where(eq(calendarEvents.projectId, projectId));
  });
  return true;
}

export async function disconnectCalendar(db: Db, actor: Actor, projectId: string): Promise<void> {
  await assertMaintains(db, actor, projectId, 'disconnect the calendar');
  await db.delete(calendars).where(eq(calendars.projectId, projectId));
}

/** Makes one project's calendar match its due dates. Only differences are sent. */
async function syncCalendar(
  { db, sealer }: CalendarOptions,
  google: Google,
  webOrigin: string,
  calendar: typeof calendars.$inferSelect,
): Promise<void> {
  const { projectId, calendarId } = calendar;
  const due = await db
    .select({ number: tasks.number, title: tasks.title, dueOn: tasks.dueOn, assignee: users.name })
    .from(tasks)
    .innerJoin(users, eq(users.id, tasks.assigneeId))
    .where(and(eq(tasks.projectId, projectId), isNotNull(tasks.dueOn), ne(tasks.status, 'done')));
  const shown = await db.select().from(calendarEvents).where(eq(calendarEvents.projectId, projectId));

  const events = due.map(({ number, title, dueOn, assignee }): [number, CalendarEvent] => [
    number,
    {
      id: eventId(number),
      title: `${taskKey(number)} ${title}`,
      description: `Assigned to ${assignee}\n${webOrigin}/tasks/${taskKey(number)}`,
      day: dueOn!,
    },
  ]);
  const wanted = new Set(events.map(([number]) => number));
  const known = new Map(shown.map((event) => [event.taskNumber, event.content]));
  const changed = events.filter(([number, event]) => known.get(number) !== JSON.stringify(event));
  const extra = shown.filter(({ taskNumber }) => !wanted.has(taskNumber));
  if (!changed.length && !extra.length && calendar.syncedAt) return;

  const accessToken = await google.accessToken(sealer.open(calendar.refreshTokenSealed, tokenPurpose));
  // Remembered one by one, so an interruption never means starting over.
  for (const [taskNumber, event] of changed) {
    await google.putEvent(accessToken, calendarId, event);
    const content = JSON.stringify(event);
    await db
      .insert(calendarEvents)
      .values({ projectId, taskNumber, content })
      .onConflictDoUpdate({ target: [calendarEvents.projectId, calendarEvents.taskNumber], set: { content } });
  }
  for (const { taskNumber } of extra) {
    await google.deleteEvent(accessToken, calendarId, eventId(taskNumber));
    await db
      .delete(calendarEvents)
      .where(and(eq(calendarEvents.projectId, projectId), eq(calendarEvents.taskNumber, taskNumber)));
  }
  await db.update(calendars).set({ syncedAt: new Date() }).where(isSame(calendar));
}

/** Google allows the letters a to v and digits. Task numbers are never reused, so neither are these. */
const eventId = (taskNumber: number) => `cadence${taskNumber}`;

/** Not when it was connected again in the meantime. */
const isSame = (calendar: typeof calendars.$inferSelect) =>
  and(eq(calendars.projectId, calendar.projectId), eq(calendars.refreshTokenSealed, calendar.refreshTokenSealed));

export async function syncCalendars(
  options: CalendarOptions & { webOrigin: string; logError?: (error: unknown) => void },
): Promise<void> {
  const { db, google, webOrigin, logError = console.error } = options;
  if (!google) return;
  const connected = await db
    .select({ calendar: calendars })
    .from(calendars)
    .innerJoin(projects, eq(projects.id, calendars.projectId))
    .where(isNull(calendars.problem));
  for (const { calendar } of connected) {
    try {
      await syncCalendar(options, google, webOrigin, calendar);
    } catch (error) {
      if (error instanceof CalendarGone) {
        await db.update(calendars).set({ problem: error.message }).where(isSame(calendar));
      } else {
        // One project's trouble must not hold up the others. The next round tries again.
        logError(error);
      }
    }
  }
}

export function startCalendarSync(options: Parameters<typeof syncCalendars>[0], everyMs = 20_000) {
  const { logError = console.error } = options;
  const stopping = new AbortController();
  async function loop() {
    while (!stopping.signal.aborted) {
      await syncCalendars(options).catch(logError);
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, everyMs);
        stopping.signal.addEventListener('abort', () => (clearTimeout(timer), resolve()), { once: true });
        if (stopping.signal.aborted) resolve();
      });
    }
  }
  const running = options.google ? loop() : Promise.resolve();
  return {
    stop: () => {
      stopping.abort();
      return running;
    },
  };
}
