import {
  boardColumnSchema,
  sectionText,
  taskKey,
  taskNumberOf,
  taskStatusSchema,
  type Activity,
  type ActivityPage,
  type Note,
  type TaskDetail,
  type TaskSummary,
} from '@cadence/contracts';
import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';
import type { Db } from '../../db/client.ts';
import { activity, comments, noteReplies, notes, projectMembers, projects, tasks, users } from '../../db/schema.ts';
import { notFound } from '../../lib/errors.ts';
import { withColors } from '../projects/tags.ts';
import { queueActivity } from '../notices/outbox.ts';
import { canWorkRole, moveBlock, permissionsFor, type Actor, type ProjectActor } from './policy.ts';

export type TaskRow = typeof tasks.$inferSelect & { isCadenceOn: boolean };

export const keyOf = taskKey;

export function numberFrom(key: string): number {
  const number = taskNumberOf(key);
  if (number === null) throw notFound('Task');
  return number;
}

/** Limits tasks to the projects someone belongs to. To everyone else a task does not exist. */
const isMemberOfTask = (actor: Actor) =>
  and(eq(projectMembers.projectId, tasks.projectId), eq(projectMembers.userId, actor.id));

/** Loads a task and holds it until the transaction ends, so two people cannot change it at once. */
export async function lockTask(
  tx: Db,
  actor: Actor,
  number: number,
): Promise<{ task: TaskRow; member: ProjectActor }> {
  const [found] = await tx
    .select({ task: tasks, role: projectMembers.role, isCadenceOn: projects.isCadenceOn })
    .from(tasks)
    .innerJoin(projectMembers, isMemberOfTask(actor))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(eq(tasks.number, number))
    .for('update', { of: tasks });
  if (!found) throw notFound('Task');
  return { task: { ...found.task, isCadenceOn: found.isCadenceOn }, member: { ...actor, role: found.role } };
}

export async function record(
  tx: Db,
  taskNumber: number,
  actor: Actor,
  kind: Activity['kind'],
  detail: string | null = null,
): Promise<void> {
  const [entry] = await tx
    .insert(activity)
    .values({ taskNumber, actorId: actor.id, kind, detail })
    .returning({ id: activity.id });
  if (entry) await queueActivity(tx, entry.id, kind);
}

const creator = alias(users, 'creator');
const assignee = alias(users, 'assignee');
const reviewer = alias(users, 'reviewer');
const approver = alias(users, 'approver');

async function selectTasks(db: Db, actor: Actor, where?: SQL) {
  const rows = await db
    .select({
      task: tasks,
      role: projectMembers.role,
      project: { id: projects.id, name: projects.name },
      isCadenceOn: projects.isCadenceOn,
      projectTags: projects.tags,
      creator: { id: creator.id, name: creator.name },
      assignee: { id: assignee.id, name: assignee.name },
      reviewer: { id: reviewer.id, name: reviewer.name },
      approvedBy: { id: approver.id, name: approver.name },
    })
    .from(tasks)
    .innerJoin(projectMembers, isMemberOfTask(actor))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(creator, eq(creator.id, tasks.creatorId))
    .innerJoin(assignee, eq(assignee.id, tasks.assigneeId))
    .innerJoin(reviewer, eq(reviewer.id, tasks.reviewerId))
    .leftJoin(approver, eq(approver.id, tasks.approvedById))
    .where(where)
    .orderBy(sql`${tasks.dueOn} asc nulls last`, asc(tasks.number));
  return rows.map(({ isCadenceOn, ...row }) => ({ ...row, task: { ...row.task, isCadenceOn } }));
}
type JoinedTask = Awaited<ReturnType<typeof selectTasks>>[number];

const iso = (value: Date | null) => value?.toISOString() ?? null;

function toSummary(row: JoinedTask, actor: Actor): TaskSummary {
  const { task } = row;
  const member = { ...actor, role: row.role };
  const can = permissionsFor(task, member);
  // Maintainers may review everything, but only what was meant for them is waiting on them.
  const isAskedToReview = can.review && (actor.id === task.reviewerId || actor.id === task.creatorId);
  return {
    key: keyOf(task.number),
    title: task.title,
    description: task.description,
    status: task.status,
    blockedMoves: Object.fromEntries(
      boardColumnSchema.options.flatMap((column) => {
        const block = moveBlock(task, member, column);
        return block ? [[column, block]] : [];
      }),
    ),
    project: row.project,
    creator: row.creator,
    assignee: row.assignee,
    reviewer: row.reviewer,
    dueOn: task.dueOn,
    tags: withColors(task.tags, row.projectTags),
    rhythm: task.isCadenceOn ? task.rhythm : null,
    repos: task.repos,
    branch: task.branch,
    sourceUrl: task.sourceUrl,
    createdAt: task.createdAt.toISOString(),
    submittedAt: iso(task.submittedAt),
    approvedAt: iso(task.approvedAt),
    approvedBy: row.approvedBy,
    nextStep: can.editSolution ? 'write' : isAskedToReview ? 'review' : null,
  };
}

export async function findTasks(db: Db, actor: Actor, where?: SQL): Promise<TaskSummary[]> {
  return (await selectTasks(db, actor, where)).map((row) => toSummary(row, actor));
}

export async function getTask(db: Db, actor: Actor, number: number): Promise<TaskDetail> {
  const [row] = await selectTasks(db, actor, eq(tasks.number, number));
  if (!row) throw notFound('Task');
  const member = { ...actor, role: row.role };

  const commentRows = await db
    .select({ comment: comments, author: { id: users.id, name: users.name } })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(eq(comments.taskNumber, number))
    .orderBy(asc(comments.createdAt));

  return {
    ...toSummary(row, actor),
    sections: row.task.sections,
    version: row.task.version,
    savedAt: iso(row.task.savedAt),
    notes: await findNotes(db, member, row.task),
    comments: commentRows
      .filter(({ comment }) => comment.parentId === null)
      .map(({ comment, author }) => ({
        id: comment.id,
        kind: comment.kind,
        author,
        text: comment.text,
        createdAt: comment.createdAt.toISOString(),
        resolvedAt: iso(comment.resolvedAt),
        replies: commentRows
          .filter((reply) => reply.comment.parentId === comment.id)
          .map((reply) => ({
            id: reply.comment.id,
            author: reply.author,
            text: reply.comment.text,
            createdAt: reply.comment.createdAt.toISOString(),
          })),
        can: { resolve: isOpenRequest(comment) && canResolve(row.task, comment, member) },
      })),
    activity: await findActivity(db, eq(activity.taskNumber, number)),
    can: permissionsFor(row.task, member),
  };
}

async function findNotes(db: Db, actor: ProjectActor, task: TaskRow): Promise<Note[]> {
  const rows = await db
    .select({ note: notes, author: { id: users.id, name: users.name } })
    .from(notes)
    .innerJoin(users, eq(users.id, notes.authorId))
    .where(eq(notes.taskNumber, task.number))
    .orderBy(asc(notes.createdAt));
  if (!rows.length) return [];

  const replies = await db
    .select({ reply: noteReplies, author: { id: users.id, name: users.name } })
    .from(noteReplies)
    .innerJoin(users, eq(users.id, noteReplies.authorId))
    .where(
      inArray(
        noteReplies.noteId,
        rows.map((r) => r.note.id),
      ),
    )
    .orderBy(asc(noteReplies.createdAt));

  const canEdit = permissionsFor(task, actor).editSolution;
  return rows.map(({ note, author }) => {
    const section = task.sections.find((s) => s.id === note.sectionId);
    const isOpen = note.resolvedAt === null;
    return {
      id: note.id,
      sectionId: note.sectionId,
      sectionTitle: section?.title || note.sectionTitle,
      kind: note.kind,
      author,
      text: note.text,
      proposed: note.proposed,
      before: note.proposed === null ? null : isOpen && section ? sectionText(section) : note.before,
      createdAt: note.createdAt.toISOString(),
      resolved: isOpen ? null : note.applied ? 'applied' : 'resolved',
      replies: replies
        .filter((r) => r.reply.noteId === note.id)
        .map((r) => ({
          id: r.reply.id,
          author: r.author,
          text: r.reply.text,
          createdAt: r.reply.createdAt.toISOString(),
        })),
      can: {
        resolve: isOpen && canResolve(task, note, actor),
        apply: isOpen && canEdit && note.proposed !== null && section !== undefined,
      },
    };
  });
}

export const isOpenRequest = (comment: typeof comments.$inferSelect) =>
  comment.kind === 'change_request' && comment.resolvedAt === null;

/** For notes and change requests: whoever raised it, or whoever has to act on it. */
export const canResolve = (task: TaskRow, note: { authorId: string }, actor: ProjectActor) =>
  canWorkRole(actor.role) && (actor.id === task.assigneeId || actor.id === note.authorId);

const selectActivity = (db: Db) =>
  db
    .select({ entry: activity, actor: { id: users.id, name: users.name } })
    .from(activity)
    .innerJoin(users, eq(users.id, activity.actorId));

const toActivity = ({ entry, actor }: Awaited<ReturnType<typeof selectActivity>>[number]): Activity => ({
  id: entry.id,
  taskKey: keyOf(entry.taskNumber),
  actor,
  kind: entry.kind,
  detail: entry.detail,
  createdAt: entry.createdAt.toISOString(),
});

async function findActivity(db: Db, where: SQL): Promise<Activity[]> {
  return (await selectActivity(db).where(where).orderBy(asc(activity.createdAt))).map(toActivity);
}

/** The latest news from every project someone belongs to. */
export async function findRecentActivity(db: Db, actor: Actor, limit: number): Promise<Activity[]> {
  const rows = await selectActivity(db)
    .innerJoin(tasks, eq(tasks.number, activity.taskNumber))
    .innerJoin(projectMembers, isMemberOfTask(actor))
    .orderBy(desc(activity.createdAt))
    .limit(limit);
  return rows.map(toActivity);
}

const activityPageLength = 30;

/** One project's news, newest first. Call it only for someone who belongs to the project. */
export async function findProjectActivity(
  db: Db,
  projectId: string,
  { before, actorId }: { before?: string | undefined; actorId?: string | undefined },
): Promise<ActivityPage> {
  const rows = await db
    .select({ entry: activity, actor: { id: users.id, name: users.name }, taskTitle: tasks.title })
    .from(activity)
    .innerJoin(users, eq(users.id, activity.actorId))
    .innerJoin(tasks, eq(tasks.number, activity.taskNumber))
    .where(
      and(
        eq(tasks.projectId, projectId),
        actorId ? eq(activity.actorId, actorId) : undefined,
        before
          ? sql`(${activity.createdAt}, ${activity.id}) < (select a.created_at, a.id from activity a where a.id = ${before})`
          : undefined,
      ),
    )
    .orderBy(desc(activity.createdAt), desc(activity.id))
    .limit(activityPageLength + 1);
  return {
    entries: rows.slice(0, activityPageLength).map((row) => ({ ...toActivity(row), taskTitle: row.taskTitle })),
    hasMore: rows.length > activityPageLength,
  };
}

export const allStatuses = taskStatusSchema.options;
