import { loginSchema, type Me } from '@precode/contracts';
import { sql } from 'drizzle-orm';
import { Hono, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Db } from '../../db/client.ts';
import { users } from '../../db/schema.ts';
import { AppError, unauthenticated } from '../../lib/errors.ts';
import { readBody, type AppEnv } from '../../lib/http.ts';
import type { Actor } from '../tasks/policy.ts';
import { createSession, deleteSession, findActor, sessionDays } from './sessions.ts';
import { createLoginThrottle } from './throttle.ts';

const cookieName = 'precode_session';

// Checked when the email is unknown, so response times don't reveal who has an account.
const decoyHash = Bun.password.hashSync('no account has this password');

const toMe = ({ id, name, email, role }: Actor): Me => ({ id, name, email, role });

export function requireSession(db: Db): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const token = getCookie(c, cookieName);
    const actor = token ? await findActor(db, token) : undefined;
    if (!actor) throw unauthenticated();
    c.set('actor', actor);
    await next();
  };
}

export function authRoutes(db: Db, { secureCookie }: { secureCookie: boolean }) {
  const throttle = createLoginThrottle();
  const cookie = { path: '/', httpOnly: true, sameSite: 'Lax', secure: secureCookie } as const;

  return new Hono<AppEnv>()
    .post('/login', async (c) => {
      const { email, password } = await readBody(c, loginSchema);
      throttle.check(email);
      const [user] = await db
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${email}`);
      const matches = await Bun.password.verify(password, user?.passwordHash ?? decoyHash);
      if (!user || !matches) {
        throttle.fail(email);
        throw new AppError(401, 'wrong_credentials', 'That email and password don’t match an account.');
      }
      throttle.succeed(email);
      setCookie(c, cookieName, await createSession(db, user.id), { ...cookie, maxAge: sessionDays * 24 * 60 * 60 });
      return c.json(toMe(user));
    })
    .post('/logout', async (c) => {
      const token = getCookie(c, cookieName);
      if (token) await deleteSession(db, token);
      deleteCookie(c, cookieName, cookie);
      return c.body(null, 204);
    })
    .get('/me', requireSession(db), (c) => c.json(toMe(c.var.actor)));
}
