import {
  nextTagColor,
  rhythmLabels,
  taskKeyPrefix,
  type createTaskSchema,
  type Tag,
  type importIssuesSchema,
  type messageSchema,
  type TaskDetail,
  type taskFilterSchema,
  type TaskSummary,
  type updateTaskSchema,
} from '@cadence/contracts';
import { and, eq, ilike, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { activity, comments, projects, tasks } from '../../db/schema.ts';
import { conflict, forbidden, invalid, notFound } from '../../lib/errors.ts';
import { queueWriting } from '../notices/outbox.ts';
import { findMember, projectOf } from '../projects/access.ts';
import { isSameTag, sortTags } from '../projects/tags.ts';
import { assertCan } from './guards.ts';
import { canReviewRole, canWorkRole, type Actor, type ProjectActor } from './policy.ts';
import {
  canResolve,
  findTasks,
  getTask,
  isOpenRequest,
  lockTask,
  numberFrom,
  record,
  type TaskRow,
} from './repository.ts';

/** Descriptions are Markdown. Search looks at what people read, not at escapes such as snake\_case or at link targets. */
const readableDescription = sql`regexp_replace(
  regexp_replace(
    replace(replace(replace(${tasks.description}, '&lt;', '<'), '&gt;', '>'), '&amp;', '&'),
    '\\]\\((user:|/tasks/)[^)]*\\)', ']', 'g'
  ),
  '\\\\([^[:alnum:][:space:]])', '\\1', 'g'
)`;

export function listTasks(db: Db, actor: Actor, filter: z.output<typeof taskFilterSchema>): Promise<TaskSummary[]> {
  const person = { everyone: undefined, assigned: tasks.assigneeId, created: tasks.creatorId, reviewing: tasks.reviewerId }[
    filter.people
  ];
  const pattern = filter.search ? `%${filter.search.replace(/[\\%_]/g, '\\$&')}%` : undefined;
  return findTasks(
    db,
    actor,
    and(
      filter.projectId ? eq(tasks.projectId, filter.projectId) : undefined,
      person ? eq(person, actor.id) : undefined,
      pattern
        ? or(
            ilike(tasks.title, pattern),
            sql`${readableDescription} ilike ${pattern}`,
            sql`${taskKeyPrefix}::text || ${tasks.number} ilike ${pattern}`,
          )
        : undefined,
    ),
  );
}

function checkPair({ assigneeId, reviewerId }: { assigneeId: string; reviewerId: string }) {
  if (assigneeId === reviewerId) throw invalid('The reviewer must be someone other than the assignee.');
}

async function checkAssignee(tx: Db, projectId: string, id: string) {
  const member = await findMember(tx, projectId, id);
  if (!member) throw invalid('Choose an assignee who belongs to this project.');
  if (!canWorkRole(member.role)) throw invalid('Guests can’t be assigned tasks. Choose someone else.');
  return member;
}

async function checkReviewer(tx: Db, projectId: string, id: string) {
  const member = await findMember(tx, projectId, id);
  if (!member) throw invalid('Choose a reviewer who belongs to this project.');
  if (!canReviewRole(member.role)) throw invalid('The reviewer must be a maintainer or a reviewer of this project.');
  return member;
}

/** Tags are chosen from the project's. A task may keep one it already has. */
function checkTags(project: { name: string; tags: Tag[] }, tags: string[], before: string[] = []) {
  const unknown = tags.filter((tag) => !project.tags.some(({ name }) => name === tag) && !before.includes(tag));
  if (unknown.length) throw invalid(`${project.name} has no tag “${unknown.join('”, “')}”. A maintainer can add it.`);
}

function checkRhythm(project: { isCadenceOn: boolean }, rhythm: string | undefined) {
  if (rhythm && !project.isCadenceOn) throw invalid('Tasks only have a rhythm while Cadence is on in their project.');
}

export function createTask(db: Db, actor: Actor, input: z.output<typeof createTaskSchema>): Promise<TaskDetail> {
  return db.transaction(async (tx) => {
    const { project, member } = await projectOf(tx, actor, input.projectId);
    if (!canWorkRole(member.role)) throw forbidden('Guests can comment on tasks but not create them.');
    checkPair(input);
    const assignee = await checkAssignee(tx, project.id, input.assigneeId);
    await checkReviewer(tx, project.id, input.reviewerId);
    const unknown = input.repos.filter((repo) => !project.repos.includes(repo));
    if (unknown.length) throw invalid(`${unknown.join(', ')} is not a repo of ${project.name}.`);
    checkTags(project, input.tags);
    checkRhythm(project, input.rhythm);

    const [task] = await tx
      .insert(tasks)
      .values({ ...input, creatorId: actor.id })
      .returning({ number: tasks.number });
    if (!task) throw new Error('The task was not created');
    await record(tx, task.number, actor, 'created');
    await record(tx, task.number, actor, 'assigned', assignee.name);
    return getTask(tx, actor, task.number);
  });
}

/** An open issue in another tracker. */
export interface OutsideIssue {
  url: string;
  title: string;
  description: string;
  labels: string[];
  dueOn: string | null;
}

/** Creates a task for every issue that has none yet, and returns how many. Messages nobody: it can be hundreds. */
export function importTasks(
  db: Db,
  actor: Actor,
  projectId: string,
  people: z.output<typeof importIssuesSchema>,
  issues: OutsideIssue[],
): Promise<number> {
  return db.transaction(async (tx) => {
    // One import at a time.
    await tx.select({ id: projects.id }).from(projects).where(eq(projects.id, projectId)).for('update');
    const { project, member } = await projectOf(tx, actor, projectId);
    if (!canWorkRole(member.role)) throw forbidden('Guests can comment on tasks but not create them.');
    checkPair(people);
    const assignee = await checkAssignee(tx, projectId, people.assigneeId);
    await checkReviewer(tx, projectId, people.reviewerId);
    if (!issues.length) return 0;

    const tags = [...project.tags];
    /** Uses the project's spelling of a tag, and adds the tag if the project has none like it. */
    const toTag = (label: string) => {
      const known = tags.find((tag) => isSameTag(tag.name, label));
      if (!known) tags.push({ name: label, color: nextTagColor(tags.length) });
      return known?.name ?? label;
    };
    const imported = await tx.select({ url: tasks.sourceUrl }).from(tasks).where(eq(tasks.projectId, projectId));
    const knownUrls = new Set(imported.map(({ url }) => url));
    const fresh = issues.filter(({ url }) => !knownUrls.has(url));
    if (!fresh.length) return 0;

    const created = await tx
      .insert(tasks)
      .values(
        fresh.map(({ url, title, description, labels, dueOn }) => ({
          title: title.trim().slice(0, 200) || 'Untitled',
          description: description.trim().slice(0, 20_000),
          tags: [...new Set(labels.map((label) => label.trim().slice(0, 40).trim()).filter(Boolean).map(toTag))].slice(0, 20),
          dueOn,
          projectId,
          creatorId: actor.id,
          ...people,
          sourceUrl: url,
        })),
      )
      .onConflictDoNothing({ target: [tasks.projectId, tasks.sourceUrl] })
      .returning({ number: tasks.number });
    if (created.length) {
      await tx.update(projects).set({ tags: sortTags(tags) }).where(eq(projects.id, projectId));
      await tx.insert(activity).values(
        created.flatMap(({ number: taskNumber }) => [
          { taskNumber, actorId: actor.id, kind: 'created' as const },
          { taskNumber, actorId: actor.id, kind: 'assigned' as const, detail: assignee.name },
        ]),
      );
    }
    return created.length;
  });
}

export function updateTask(
  db: Db,
  actor: Actor,
  key: string,
  input: z.output<typeof updateTaskSchema>,
): Promise<TaskDetail> {
  return db.transaction(async (tx) => {
    const { task, member } = await lockTask(tx, actor, numberFrom(key));
    assertCan(task, member, 'updateDetails', 'edit this task');

    if (input.tags) {
      const { project } = await projectOf(tx, actor, task.projectId);
      checkTags(project, input.tags, task.tags);
    }
    checkRhythm(task, input.rhythm);
    if (input.rhythm && input.rhythm !== task.rhythm) assertCan(task, member, 'setRhythm', 'change the rhythm');

    const next = { ...task, ...input };
    // Only the person being changed is checked. The other one may have left the project, and is replaced next.
    checkPair(next);
    if (next.assigneeId !== task.assigneeId) {
      const assignee = await checkAssignee(tx, task.projectId, next.assigneeId);
      await record(tx, task.number, actor, 'assigned', assignee.name);
    }
    if (next.reviewerId !== task.reviewerId) {
      const reviewer = await checkReviewer(tx, task.projectId, next.reviewerId);
      await record(tx, task.number, actor, 'reviewer_changed', reviewer.name);
    }

    const details = { title: 'title', description: 'description', dueOn: 'due date', tags: 'tags' } as const;
    const changed = (Object.keys(details) as (keyof typeof details)[]).filter(
      (field) => JSON.stringify(next[field]) !== JSON.stringify(task[field]),
    );
    const changes: string[] = changed.map((field) => details[field]);
    if (next.rhythm !== task.rhythm) changes.push(`rhythm to ${rhythmLabels[next.rhythm]}`);
    if (changes.length) await record(tx, task.number, actor, 'details_changed', changes.join(', '));
    if (Object.keys(input).length) await tx.update(tasks).set(input).where(eq(tasks.number, task.number));
    return getTask(tx, actor, task.number);
  });
}

export function addComment(
  db: Db,
  actor: Actor,
  key: string,
  { text }: z.output<typeof messageSchema>,
): Promise<TaskDetail> {
  return db.transaction(async (tx) => {
    const { task, member } = await lockTask(tx, actor, numberFrom(key));
    assertCan(task, member, 'comment', 'comment on this task');
    const [comment] = await tx
      .insert(comments)
      .values({ taskNumber: task.number, authorId: actor.id, text })
      .returning({ id: comments.id });
    if (comment) await queueWriting(tx, { commentId: comment.id });
    return getTask(tx, actor, task.number);
  });
}

/** Runs one change to a comment with its task locked, so two people cannot change it at once. */
async function changeComment(
  db: Db,
  actor: Actor,
  commentId: string,
  change: (tx: Db, task: TaskRow, member: ProjectActor, comment: typeof comments.$inferSelect) => Promise<void>,
): Promise<TaskDetail> {
  const [found] = await db.select({ taskNumber: comments.taskNumber }).from(comments).where(eq(comments.id, commentId));
  if (!found) throw notFound('Comment');
  return db.transaction(async (tx) => {
    const { task, member } = await lockTask(tx, actor, found.taskNumber);
    const [comment] = await tx.select().from(comments).where(eq(comments.id, commentId));
    if (!comment) throw notFound('Comment');
    await change(tx, task, member, comment);
    return getTask(tx, actor, task.number);
  });
}

export function replyToComment(db: Db, actor: Actor, commentId: string, { text }: z.output<typeof messageSchema>) {
  return changeComment(db, actor, commentId, async (tx, task, member, comment) => {
    assertCan(task, member, 'comment', 'reply to this comment');
    // Threads are one level deep: answering a reply continues its thread.
    const [reply] = await tx
      .insert(comments)
      .values({ taskNumber: task.number, parentId: comment.parentId ?? comment.id, authorId: actor.id, text })
      .returning({ id: comments.id });
    if (reply) await queueWriting(tx, { commentId: reply.id });
  });
}

export function resolveChangeRequest(db: Db, actor: Actor, commentId: string) {
  return changeComment(db, actor, commentId, async (tx, task, member, comment) => {
    if (comment.kind !== 'change_request') throw invalid('Only change requests can be resolved.');
    if (!canResolve(task, comment, member)) {
      throw forbidden('Only the assignee or whoever asked for the change can resolve it.');
    }
    if (!isOpenRequest(comment)) throw conflict('request_closed', 'This change request is already resolved.');
    await tx.update(comments).set({ resolvedAt: new Date() }).where(eq(comments.id, comment.id));
    await record(tx, task.number, actor, 'request_resolved');
  });
}
