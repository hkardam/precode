import type { Dashboard } from '@cadence/contracts';
import { and, eq, ne, or } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { tasks } from '../../db/schema.ts';
import type { AppEnv } from '../../lib/http.ts';
import { findActivity, findTasks } from '../tasks/repository.ts';

export function dashboardRoutes(db: Db) {
  return new Hono<AppEnv>().get('/', async (c) => {
    const { actor } = c.var;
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
    const dashboard: Dashboard = {
      toWrite: active.filter((t) => t.nextStep === 'write'),
      toReview: active.filter((t) => t.nextStep === 'review'),
      mine: active.filter((t) => t.assignee.id === actor.id),
      ready: active.filter((t) => t.status === 'approved'),
      activity: await findActivity(db, { newest: 8 }),
    };
    return c.json(dashboard);
  });
}
