import type { Dashboard } from '@cadence/contracts';
import { and, eq, ne, or } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { tasks } from '../../db/schema.ts';
import type { Actor } from '../tasks/policy.ts';
import { findRecentActivity, findTasks } from '../tasks/repository.ts';

export async function getDashboard(db: Db, actor: Actor): Promise<Dashboard> {
  const active = await findTasks(
    db,
    actor,
    and(
      ne(tasks.status, 'done'),
      or(
        eq(tasks.assigneeId, actor.id),
        eq(tasks.reviewerId, actor.id),
        eq(tasks.creatorId, actor.id),
        eq(tasks.status, 'approved'),
      ),
    ),
  );
  return {
    toWrite: active.filter((t) => t.nextStep === 'write'),
    toReview: active.filter((t) => t.nextStep === 'review'),
    mine: active.filter((t) => t.assignee.id === actor.id),
    ready: active.filter((t) => t.status === 'approved'),
    activity: await findRecentActivity(db, actor, 8),
  };
}
