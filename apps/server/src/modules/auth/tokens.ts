import type { NewToken, Token, TokenScope } from '@cadence/contracts';
import { and, desc, eq, gt, isNull, lt, or } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { apiTokens, users } from '../../db/schema.ts';
import { forbidden, notFound } from '../../lib/errors.ts';
import { canReviewRole, type Actor } from '../tasks/policy.ts';
import { hashToken, newSecret } from './secrets.ts';

const day = 24 * 60 * 60 * 1000;
const kinds: Record<TokenScope, { prefix: string; days: number }> = {
  full: { prefix: 'cad_', days: 90 },
  check: { prefix: 'cadci_', days: 365 },
};

const toToken = (row: typeof apiTokens.$inferSelect, owner: { id: string; name: string }): Token => ({
  id: row.id,
  name: row.name,
  scope: row.scope,
  owner: { id: owner.id, name: owner.name },
  createdAt: row.createdAt.toISOString(),
  lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
  expiresAt: row.expiresAt.toISOString(),
});

export async function createToken(
  db: Db,
  owner: { id: string; name: string },
  scope: TokenScope,
  name: string,
): Promise<NewToken> {
  await db.delete(apiTokens).where(lt(apiTokens.expiresAt, new Date()));
  const secret = newSecret(kinds[scope].prefix);
  const expiresAt = new Date(Date.now() + kinds[scope].days * day);
  const [row] = await db
    .insert(apiTokens)
    .values({ tokenHash: hashToken(secret), userId: owner.id, name, scope, expiresAt })
    .returning();
  if (!row) throw new Error('The token was not created');
  return { ...toToken(row, owner), secret };
}

export function createCheckToken(db: Db, actor: Actor, name: string): Promise<NewToken> {
  if (!canReviewRole(actor.role)) throw forbidden('Only admins and leads can create tokens for GitLab CI.');
  return createToken(db, actor, 'check', name);
}

export async function findTokenActor(db: Db, secret: string): Promise<{ actor: Actor; scope: TokenScope } | undefined> {
  const now = new Date();
  const [found] = await db
    .select({
      id: apiTokens.id,
      scope: apiTokens.scope,
      actor: { id: users.id, name: users.name, email: users.email, role: users.role },
    })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(and(eq(apiTokens.tokenHash, hashToken(secret)), gt(apiTokens.expiresAt, now)));
  if (!found) return undefined;

  // To the nearest hour is enough to spot unused tokens, and saves a write on every request.
  const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
  await db
    .update(apiTokens)
    .set({ lastUsedAt: now })
    .where(and(eq(apiTokens.id, found.id), or(isNull(apiTokens.lastUsedAt), lt(apiTokens.lastUsedAt, hourAgo))));
  return { actor: found.actor, scope: found.scope };
}

/** People manage their own tokens. Admins and leads also manage every CI token, in case its owner is away. */
const manageable = (actor: Actor) =>
  or(eq(apiTokens.userId, actor.id), canReviewRole(actor.role) ? eq(apiTokens.scope, 'check') : undefined);

export async function listTokens(db: Db, actor: Actor): Promise<Token[]> {
  const rows = await db
    .select({ token: apiTokens, owner: { id: users.id, name: users.name } })
    .from(apiTokens)
    .innerJoin(users, eq(users.id, apiTokens.userId))
    .where(and(manageable(actor), gt(apiTokens.expiresAt, new Date())))
    .orderBy(desc(apiTokens.createdAt));
  return rows.map(({ token, owner }) => toToken(token, owner));
}

export async function revokeToken(db: Db, actor: Actor, id: string): Promise<void> {
  const revoked = await db
    .delete(apiTokens)
    .where(and(eq(apiTokens.id, id), manageable(actor)))
    .returning({ id: apiTokens.id });
  if (!revoked.length) throw notFound('Token');
}

export async function deleteToken(db: Db, secret: string): Promise<void> {
  await db.delete(apiTokens).where(eq(apiTokens.tokenHash, hashToken(secret)));
}
