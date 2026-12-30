import { boardColumnLabels, moveBlockLabels, type moveTaskSchema, type TaskDetail } from '@cadence/contracts';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { tasks } from '../../db/schema.ts';
import { conflict, forbidden } from '../../lib/errors.ts';
import { branchName } from './branch.ts';
import { columnOf, hasStarted, isBeforeReview, moveBlock, type Actor } from './policy.ts';
import { getTask, keyOf, lockTask, numberFrom, record } from './repository.ts';

/** Moves a task to another column of the board. Leaves the same traces as the buttons on the task do. */
export function moveTask(db: Db, actor: Actor, key: string, { to }: z.output<typeof moveTaskSchema>): Promise<TaskDetail> {
  return db.transaction(async (tx) => {
    const { task, member } = await lockTask(tx, actor, numberFrom(key));
    const block = moveBlock(task, member, to);
    if (block === 'people' || block === 'assignee') throw forbidden(moveBlockLabels[block]);
    if (block) {
      throw conflict('move_blocked', `Can’t move ${keyOf(task.number)} to “${boardColumnLabels[to]}”. ${moveBlockLabels[block]}`);
    }
    if (columnOf(task.status) === to) return getTask(tx, actor, task.number);

    const values: Partial<typeof tasks.$inferInsert> = { status: to };
    let entry: Parameters<typeof record>[3] = 'details_changed';
    let detail: string | null = `status to “${boardColumnLabels[to]}”`;

    // An approval is for one text. Once that can change again, or is back in review, it no longer counts.
    if (to === 'submitted' || isBeforeReview(to)) Object.assign(values, { approvedAt: null, approvedById: null });
    // Going back to review keeps the first submitter, who may not approve it.
    if (to === 'submitted' && (task.submittedById === null || isBeforeReview(task.status))) {
      Object.assign(values, { submittedAt: new Date(), submittedById: actor.id });
      [entry, detail] = ['submitted', null];
    }
    if (to === 'in_progress') {
      const branch = task.branch ?? branchName(keyOf(task.number), task.title);
      values.branch = branch;
      if (!hasStarted(task.status)) [entry, detail] = ['started', branch];
    }
    if (to === 'done') [entry, detail] = ['done', null];

    await tx.update(tasks).set(values).where(eq(tasks.number, task.number));
    await record(tx, task.number, actor, entry, detail);
    return getTask(tx, actor, task.number);
  });
}
