import type { Member } from '@cadence/contracts';
import { and, asc, count, eq, ne } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { tasks, users } from '../../db/schema.ts';
import type { AppEnv } from '../../lib/http.ts';

export function memberRoutes(db: Db) {
  return new Hono<AppEnv>().get('/', async (c) => {
    const members: Member[] = await db
      .select({
        id: users.id,
        name: users.name,
        role: users.role,
        capacity: users.capacity,
        openTasks: count(tasks.number),
      })
      .from(users)
      .leftJoin(tasks, and(eq(tasks.assigneeId, users.id), ne(tasks.status, 'done')))
      .groupBy(users.id)
      .orderBy(asc(users.name));
    return c.json(members);
  });
}
