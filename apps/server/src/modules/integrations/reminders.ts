import { and, asc, eq, isNull, ne, or } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import { taskKey } from '@cadence/contracts';
import type { Db } from '../../db/client.ts';
import { outbox, projects, tasks, users } from '../../db/schema.ts';

const minute = 60_000;

/** The calendar day, weekday and hour somewhere. */
export function localTime(timeZone: string, now: Date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    hour: Number(parts.hour),
    isWeekend: parts.weekday === 'Sat' || parts.weekday === 'Sun',
  };
}

/** Queues today's reminder for every project whose time has come. Safe to run on several servers. */
export async function queueReminders(db: Db, now = new Date()): Promise<void> {
  const all = await db.select().from(projects).where(eq(projects.botMode, 'auto_remind'));
  for (const project of all) {
    const { day, hour, isWeekend } = localTime(project.timeZone, now);
    // A server that was off at the time may still catch up in the next hour, but not in the evening.
    const isTime = hour === project.remindHour || hour === project.remindHour + 1;
    if (!isTime || isWeekend || project.lastRemindedOn === day) continue;
    await db.transaction(async (tx) => {
      const claimed = await tx
        .update(projects)
        .set({ lastRemindedOn: day })
        .where(and(eq(projects.id, project.id), or(isNull(projects.lastRemindedOn), ne(projects.lastRemindedOn, day))))
        .returning({ id: projects.id });
      if (claimed.length) await tx.insert(outbox).values({ remindProjectId: project.id });
    });
  }
}

export function startReminders(db: Db, logError: (error: unknown) => void = console.error) {
  let running = Promise.resolve();
  const timer = setInterval(() => {
    running = running.then(() => queueReminders(db)).catch(logError);
  }, minute);
  return {
    stop: () => {
      clearInterval(timer);
      return running;
    },
  };
}

export interface ReminderItem {
  key: string;
  title: string;
  /** Like "overdue · Aarav". */
  reason: string;
}

/** What a project should be reminded of: work that is late or due by tomorrow, and reviews that are waiting. */
export async function reminderItems(db: Db, projectId: string, now = new Date()): Promise<ReminderItem[]> {
  const assignee = alias(users, 'assignee');
  const reviewer = alias(users, 'reviewer');
  const [project] = await db.select().from(projects).where(eq(projects.id, projectId));
  if (!project) return [];
  const rows = await db
    .select({ task: tasks, assignee: assignee.name, reviewer: reviewer.name })
    .from(tasks)
    .innerJoin(assignee, eq(assignee.id, tasks.assigneeId))
    .innerJoin(reviewer, eq(reviewer.id, tasks.reviewerId))
    .where(and(eq(tasks.projectId, projectId), ne(tasks.status, 'done')))
    .orderBy(asc(tasks.dueOn), asc(tasks.number));

  const today = localTime(project.timeZone, now).day;
  const tomorrow = new Date(Date.parse(today) + 24 * 60 * minute).toISOString().slice(0, 10);
  return rows.flatMap(({ task, ...names }) => {
    const reasons = [
      task.dueOn && task.dueOn < today && 'overdue',
      task.dueOn === today && 'due today',
      task.dueOn === tomorrow && 'due tomorrow',
      task.status === 'submitted' && 'waiting for review',
    ].filter(Boolean);
    if (!reasons.length) return [];
    // Names whoever has to act next.
    const person = task.status === 'submitted' ? names.reviewer : names.assignee;
    return [{ key: taskKey(task.number), title: task.title, reason: `${reasons.join(', ')} · ${person}` }];
  });
}
