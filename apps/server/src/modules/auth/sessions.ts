import { and, eq, gt, lt } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { sessions, users } from '../../db/schema.ts';
import type { Actor } from '../tasks/policy.ts';
import { hashToken, newSecret } from './secrets.ts';

export const sessionDays = 30;

export async function createSession(db: Db, userId: string): Promise<string> {
  await db.delete(sessions).where(lt(sessions.expiresAt, new Date()));
  const token = newSecret();
  const expiresAt = new Date(Date.now() + sessionDays * 24 * 60 * 60 * 1000);
  await db.insert(sessions).values({ tokenHash: hashToken(token), userId, expiresAt });
  return token;
}

export async function findActor(db: Db, token: string): Promise<Actor | undefined> {
  const [actor] = await db
    .select({ id: users.id, name: users.name, email: users.email, role: users.role })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.tokenHash, hashToken(token)), gt(sessions.expiresAt, new Date())));
  return actor;
}

export async function deleteSession(db: Db, token: string): Promise<void> {
  await db.delete(sessions).where(eq(sessions.tokenHash, hashToken(token)));
}
