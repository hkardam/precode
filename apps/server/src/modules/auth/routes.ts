import { loginSchema, signUpSchema, tokenLoginSchema, type Me, type TokenScope } from '@cadence/contracts';
import { sql } from 'drizzle-orm';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import type { Db } from '../../db/client.ts';
import { users } from '../../db/schema.ts';
import { AppError, conflict, forbidden, unauthenticated } from '../../lib/errors.ts';
import { readBody, type AppEnv } from '../../lib/http.ts';
import type { LiveBoards } from '../boards/live.ts';
import type { Actor } from '../tasks/policy.ts';
import { createSession, deleteSession, findActor, sessionDays } from './sessions.ts';
import { createLoginThrottle } from './throttle.ts';
import { createToken, deleteToken, findTokenActor } from './tokens.ts';

const cookieName = 'cadence_session';

// Checked when the email is unknown, so response times don't reveal who has an account.
const decoyHash = Bun.password.hashSync('no account has this password');

const toMe = ({ id, name, email }: Actor): Me => ({ id, name, email });

const bearerToken = (c: Context) => /^Bearer (\S+)$/i.exec(c.req.header('authorization') ?? '')?.[1];

/** Accepts the web app's cookie or a token. Tokens made for checks only work where the route needs just that. */
export function requireActor(db: Db, needs: TokenScope = 'full'): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    c.set('actor', await identify(db, credentialsOf(c), needs));
    await next();
  };
}

/** What a request proves who sent it with. */
export interface Credentials {
  secret?: string;
  session?: string;
}

export const credentialsOf = (c: Context): Credentials => ({
  secret: bearerToken(c),
  session: getCookie(c, cookieName),
});

export async function identify(db: Db, { secret, session }: Credentials, needs: TokenScope = 'full'): Promise<Actor> {
  if (secret) {
    const found = await findTokenActor(db, secret);
    if (!found) throw unauthenticated();
    if (needs === 'full' && found.scope !== 'full') throw forbidden('This token can only run merge request checks.');
    return found.actor;
  }
  const actor = session ? await findActor(db, session) : undefined;
  if (!actor) throw unauthenticated();
  return actor;
}

export function authRoutes(db: Db, { secureCookie, live }: { secureCookie: boolean; live: LiveBoards }) {
  const throttle = createLoginThrottle();
  const cookie = { path: '/', httpOnly: true, sameSite: 'Lax', secure: secureCookie } as const;

  async function verifyPassword({ email, password }: { email: string; password: string }) {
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
    return user;
  }

  async function signIn(c: Context, user: Actor): Promise<Me> {
    setCookie(c, cookieName, await createSession(db, user.id), { ...cookie, maxAge: sessionDays * 24 * 60 * 60 });
    return toMe(user);
  }

  return new Hono<AppEnv>()
    .post('/sign-up', async (c) => {
      const { password, ...person } = await readBody(c, signUpSchema);
      const [user] = await db
        .insert(users)
        .values({ ...person, passwordHash: await Bun.password.hash(password) })
        // The database allows one account per address, also when two requests arrive together.
        .onConflictDoNothing()
        .returning();
      if (!user) throw conflict('email_taken', 'There is already an account with this email. Sign in instead.');
      return c.json(await signIn(c, user), 201);
    })
    .post('/login', async (c) => c.json(await signIn(c, await verifyPassword(await readBody(c, loginSchema)))))
    .post('/token', async (c) => {
      const { tokenName, ...credentials } = await readBody(c, tokenLoginSchema);
      return c.json(await createToken(db, await verifyPassword(credentials), 'full', tokenName), 201);
    })
    .post('/logout', async (c) => {
      const secret = bearerToken(c);
      if (secret) await deleteToken(db, secret);
      const token = getCookie(c, cookieName);
      if (token) await deleteSession(db, token);
      deleteCookie(c, cookieName, cookie);
      await live.recheck(({ credentials }) =>
        secret ? credentials.secret === secret : credentials.session === token,
      );
      return c.body(null, 204);
    })
    .get('/me', requireActor(db), (c) => c.json(toMe(c.var.actor)));
}
