import {
  taskKeyPrefix,
  type createTaskSchema,
  type messageSchema,
  type TaskDetail,
  type taskFilterSchema,
  type TaskSummary,
  type updateTaskSchema,
} from '@cadence/contracts';
import { and, eq, ilike, or, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { comments, tasks } from '../../db/schema.ts';
import { forbidden, invalid } from '../../lib/errors.ts';
import { queueComment } from '../notices/outbox.ts';
import { findMember, projectOf } from '../projects/access.ts';
import { assertCan } from './guards.ts';
import { canReviewRole, canWorkRole, type Actor } from './policy.ts';
import { findTasks, getTask, lockTask, numberFrom, record } from './repository.ts';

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
            ilike(tasks.description, pattern),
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

export function createTask(db: Db, actor: Actor, input: z.output<typeof createTaskSchema>): Promise<TaskDetail> {
  return db.transaction(async (tx) => {
    const { project, member } = await projectOf(tx, actor, input.projectId);
    if (!canWorkRole(member.role)) throw forbidden('Guests can comment on tasks but not create them.');
    checkPair(input);
    const assignee = await checkAssignee(tx, project.id, input.assigneeId);
    await checkReviewer(tx, project.id, input.reviewerId);
    const unknown = input.repos.filter((repo) => !project.repos.includes(repo));
    if (unknown.length) throw invalid(`${unknown.join(', ')} is not a repo of ${project.name}.`);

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

export function updateTask(
  db: Db,
  actor: Actor,
  key: string,
  input: z.output<typeof updateTaskSchema>,
): Promise<TaskDetail> {
  return db.transaction(async (tx) => {
    const { task, member } = await lockTask(tx, actor, numberFrom(key));
    assertCan(task, member, 'updateDetails', 'edit this task');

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

    const details = { title: 'title', description: 'description', dueOn: 'due date', labels: 'labels' } as const;
    const changed = (Object.keys(details) as (keyof typeof details)[]).filter(
      (field) => JSON.stringify(next[field]) !== JSON.stringify(task[field]),
    );
    if (changed.length) {
      await record(tx, task.number, actor, 'details_changed', changed.map((f) => details[f]).join(', '));
    }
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
    if (comment) await queueComment(tx, comment.id);
    return getTask(tx, actor, task.number);
  });
}
