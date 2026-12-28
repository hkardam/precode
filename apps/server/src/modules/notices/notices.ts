import { findMentionedIds, findMentions, plainText, type TaskDetail, type UserRef } from '@cadence/contracts';
import { and, desc, eq, inArray, lte, or, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { activity, boardInvites, boards, comments, noteReplies, notes, outbox, projectMembers, projects, tasks, users } from '../../db/schema.ts';
import { AppError } from '../../lib/errors.ts';
import { maySpeakUp } from '../integrations/bot.ts';
import { reminderItems, type ReminderItem } from '../integrations/reminders.ts';
import type { Actor } from '../tasks/policy.ts';
import { getTask } from '../tasks/repository.ts';

/** One message to one person or to a project's channel. Each chat app decides how it looks. */
export type Notice = TaskNotice | ReminderNotice | BoardNotice;

export interface TaskNotice {
  kind: 'assigned' | 'review' | 'changes_requested' | 'approved' | 'mentioned';
  to: { person: Actor } | { projectId: string };
  by: UserRef;
  /** As the receiver sees it, so `can` says which buttons to offer. */
  task: TaskDetail;
  /** What was written, for mentions and requested changes. */
  text: string | null;
}

/** The daily list of what is late, due or waiting. */
export interface ReminderNotice {
  kind: 'reminder';
  to: { projectId: string };
  project: { id: string; name: string };
  items: ReminderItem[];
}

/** Someone asks a member of the project to come to a whiteboard. */
export interface BoardNotice {
  kind: 'board';
  to: { person: Actor };
  by: UserRef;
  board: { id: string; name: string; projectName: string };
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

async function mayTell(db: Db, taskNumber: number): Promise<boolean> {
  const [task] = await db.select({ projectId: tasks.projectId }).from(tasks).where(eq(tasks.number, taskNumber));
  return task !== undefined && maySpeakUp(db, task.projectId);
}

/** A comment, a question or suggestion, or a reply to one of them. */
async function findWriting(
  db: Db,
  { commentId, noteId, noteReplyId }: typeof outbox.$inferSelect,
): Promise<{ taskNumber: number; text: string; by: Actor } | undefined> {
  if (commentId) {
    const [found] = await db
      .select({ taskNumber: comments.taskNumber, text: comments.text, by: actorColumns })
      .from(comments)
      .innerJoin(users, eq(users.id, comments.authorId))
      .where(eq(comments.id, commentId));
    return found;
  }
  if (noteId) {
    const [found] = await db
      .select({ taskNumber: notes.taskNumber, text: notes.text, by: actorColumns })
      .from(notes)
      .innerJoin(users, eq(users.id, notes.authorId))
      .where(eq(notes.id, noteId));
    return found;
  }
  if (!noteReplyId) return undefined;
  const [found] = await db
    .select({ taskNumber: notes.taskNumber, text: noteReplies.text, by: actorColumns })
    .from(noteReplies)
    .innerJoin(notes, eq(notes.id, noteReplies.noteId))
    .innerJoin(users, eq(users.id, noteReplies.authorId))
    .where(eq(noteReplies.id, noteReplyId));
  return found;
}

async function boardNotices(db: Db, inviteId: string): Promise<Notice[]> {
  const [invite] = await db.select().from(boardInvites).where(eq(boardInvites.id, inviteId));
  if (!invite) return [];
  const [person] = await db.select(actorColumns).from(users).where(eq(users.id, invite.userId));
  const [by] = await db.select(actorColumns).from(users).where(eq(users.id, invite.invitedById));
  const [board] = await db
    .select({ id: boards.id, name: boards.name, projectId: projects.id, projectName: projects.name })
    .from(boards)
    .innerJoin(projects, eq(projects.id, boards.projectId))
    // Nothing is sent to someone who has left the project since.
    .innerJoin(
      projectMembers,
      and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, invite.userId)),
    )
    .where(eq(boards.id, invite.boardId));
  if (!person || !by || !board || !(await maySpeakUp(db, board.projectId))) return [];
  const { id, name, projectName } = board;
  return [{ kind: 'board', to: { person }, by, board: { id, name, projectName } }];
}

/** Works out who should hear about an event now. Nobody does if the task has moved on in the meantime. */
export async function noticesFor(db: Db, event: typeof outbox.$inferSelect): Promise<Notice[]> {
  if (event.remindProjectId) {
    const id = event.remindProjectId;
    const [project] = await db.select({ id: projects.id, name: projects.name }).from(projects).where(eq(projects.id, id));
    const items = (await maySpeakUp(db, id)) ? await reminderItems(db, id) : [];
    return project && items.length ? [{ kind: 'reminder', to: { projectId: id }, project, items }] : [];
  }

  if (event.boardInviteId) return boardNotices(db, event.boardInviteId);

  if (!event.activityId) {
    const found = await findWriting(db, event);
    return found && (await mayTell(db, found.taskNumber))
      ? mentionNotices(db, found.taskNumber, found.by, found.text)
      : [];
  }

  const [found] = await db
    .select({ entry: activity, by: actorColumns })
    .from(activity)
    .innerJoin(users, eq(users.id, activity.actorId))
    .where(eq(activity.id, event.activityId));
  if (!found) return [];
  const { entry, by } = found;
  if (!(await mayTell(db, entry.taskNumber))) return [];
  const task = await taskFor(db, by, entry.taskNumber);
  if (!task) return [];

  const tell = async (kind: TaskNotice['kind'], person: UserRef, text: string | null = null): Promise<Notice[]> => {
    if (person.id === by.id) return [];
    const [receiver] = await db.select(actorColumns).from(users).where(eq(users.id, person.id));
    const seen = receiver && (await taskFor(db, receiver, entry.taskNumber));
    return seen ? [{ kind, to: { person: receiver }, by, task: seen, text }] : [];
  };

  switch (entry.kind) {
    case 'created':
      // The assignee hears about the task itself.
      return mentionNotices(db, entry.taskNumber, by, task.description, task.assignee.id);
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
            eq(comments.kind, 'change_request'),
            lte(comments.createdAt, entry.createdAt),
          ),
        )
        .orderBy(desc(comments.createdAt))
        .limit(1);
      const others = reason ? await mentionNotices(db, entry.taskNumber, by, reason.text, task.assignee.id) : [];
      return [...(await tell('changes_requested', task.assignee, reason ? plainText(reason.text) : null)), ...others];
    }
    default:
      return [];
  }
}

/**
 * People picked from a list are mentioned by id. Typed mentions use first names, and when two people in a project
 * share one, both hear about it.
 */
async function mentionNotices(
  db: Db,
  taskNumber: number,
  by: Actor,
  text: string,
  exceptId?: string,
): Promise<Notice[]> {
  const names = findMentions(text);
  const ids = findMentionedIds(text);
  if (!names.length && !ids.length) return [];
  const people = await db
    .select(actorColumns)
    .from(users)
    .innerJoin(projectMembers, eq(projectMembers.userId, users.id))
    .innerJoin(tasks, and(eq(tasks.projectId, projectMembers.projectId), eq(tasks.number, taskNumber)))
    .where(or(inArray(users.id, ids), inArray(sql`lower(split_part(${users.name}, ' ', 1))`, names)));
  const notices: Notice[] = [];
  for (const person of people) {
    if (person.id === by.id || person.id === exceptId) continue;
    const task = await taskFor(db, person, taskNumber);
    if (task) notices.push({ kind: 'mentioned', to: { person }, by, task, text: plainText(text) });
  }
  return notices;
}
