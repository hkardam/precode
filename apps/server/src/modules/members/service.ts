import type { Member } from '@cadence/contracts';
import { and, asc, count, eq, ne } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { tasks, users } from '../../db/schema.ts';

export function listMembers(db: Db): Promise<Member[]> {
  return db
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
}
