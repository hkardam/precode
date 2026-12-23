import { findMentions, type TaskDetail, type UserRef } from '@cadence/contracts';
import { and, desc, eq, inArray, lte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { activity, comments, outbox, projectMembers, tasks, users } from '../../db/schema.ts';
import { AppError } from '../../lib/errors.ts';
import type { Actor } from '../tasks/policy.ts';
import { getTask } from '../tasks/repository.ts';

/** One message to one person or to a project's channel. Each chat app decides how it looks. */
export interface Notice {
  kind: 'assigned' | 'review' | 'changes_requested' | 'approved' | 'mentioned';
  to: { person: Actor } | { projectId: string };
  by: UserRef;
  /** As the receiver sees it, so `can` says which buttons to offer. */
  task: TaskDetail;
  /** What was written, for mentions and requested changes. */
  text: string | null;
}

export const receiverKey = ({ to }: Notice) =>
  'person' in to ? `person:${to.person.id}` : `project:${to.projectId}`;

const actorColumns = { id: users.id, name: users.name, email: users.email };

/** The task as someone sees it, or nothing when they have left the project since. */
async function taskFor(db: Db, person: Actor, number: number): Promise<TaskDetail | undefined> {
  try {
    return await getTask(db, person, number);
  } catch (error) {
    if (error instanceof AppError && error.status === 404) return undefined;
    throw error;
  }
}

/** Works out who should hear about an event now. Nobody does if the task has moved on in the meantime. */
export async function noticesFor(db: Db, event: typeof outbox.$inferSelect): Promise<Notice[]> {
  if (event.commentId) {
    const [found] = await db
      .select({ comment: comments, by: actorColumns })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(eq(comments.id, event.commentId));
    return found ? mentionNotices(db, found.comment.taskNumber, found.by, found.comment.text) : [];
  }

  const [found] = await db
    .select({ entry: activity, by: actorColumns })
    .from(activity)
    .innerJoin(users, eq(users.id, activity.actorId))
    .where(eq(activity.id, event.activityId!));
  if (!found) return [];
  const { entry, by } = found;
  const task = await taskFor(db, by, entry.taskNumber);
  if (!task) return [];

  const tell = async (kind: Notice['kind'], person: UserRef, text: string | null = null): Promise<Notice[]> => {
    if (person.id === by.id) return [];
    const [receiver] = await db.select(actorColumns).from(users).where(eq(users.id, person.id));
    const seen = receiver && (await taskFor(db, receiver, entry.taskNumber));
    return seen ? [{ kind, to: { person: receiver }, by, task: seen, text }] : [];
  };

  switch (entry.kind) {
    case 'assigned':
      return task.assignee.name === entry.detail && task.status !== 'done' ? tell('assigned', task.assignee) : [];
    case 'submitted':
      return task.status === 'submitted' ? tell('review', task.reviewer) : [];
    case 'approved':
      if (!task.approvedBy) return [];
      return [
        { kind: 'approved', to: { projectId: task.project.id }, by, task, text: null },
        ...(await tell('approved', task.assignee)),
      ];
    case 'changes_requested': {
      if (task.status !== 'changes') return [];
      // Requesting changes saves its explanation as a comment, just before this entry.
      const [reason] = await db
        .select({ text: comments.text })
        .from(comments)
        .where(
          and(
            eq(comments.taskNumber, entry.taskNumber),
            eq(comments.authorId, by.id),
            lte(comments.createdAt, entry.createdAt),
          ),
        )
        .orderBy(desc(comments.createdAt))
        .limit(1);
      const others = reason ? await mentionNotices(db, entry.taskNumber, by, reason.text, task.assignee.id) : [];
      return [...(await tell('changes_requested', task.assignee, reason?.text ?? null)), ...others];
    }
    default:
      return [];
  }
}

/** Mentions use first names, as in the web app. When two people in a project share one, both hear about it. */
async function mentionNotices(
  db: Db,
  taskNumber: number,
  by: Actor,
  text: string,
  exceptId?: string,
): Promise<Notice[]> {
  const names = findMentions(text);
  if (!names.length) return [];
  const people = await db
    .select(actorColumns)
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .innerJoin(tasks, and(eq(tasks.projectId, projectMembers.projectId), eq(tasks.number, taskNumber)))
    .where(inArray(sql`lower(split_part(${users.name}, ' ', 1))`, names));
  const notices: Notice[] = [];
  for (const person of people) {
    if (person.id === by.id || person.id === exceptId) continue;
    const task = await taskFor(db, person, taskNumber);
    if (task) notices.push({ kind: 'mentioned', to: { person }, by, task, text });
  }
  return notices;
}
