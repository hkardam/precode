import { sql } from 'drizzle-orm';
import type { webApi } from '@slack/bolt';
import type { Db } from '../../db/client.ts';
import { users } from '../../db/schema.ts';
import { forbidden } from '../../lib/errors.ts';
import type { Actor } from '../tasks/policy.ts';

const cacheMs = 5 * 60_000;

/** Matches Slack accounts with Cadence accounts by email. */
export function createPeople(db: Db, slack: webApi.WebClient) {
  const emails = createCache<string | null>();
  const slackIds = createCache<string | null>();
  let ownTeam: Promise<string | undefined> | undefined;

  /** The confirmed email of a full member of this workspace. Anyone could claim an address in another workspace. */
  async function emailOf(slackUserId: string): Promise<string | null> {
    ownTeam ??= slack.auth.test().then((response) => response.team_id);
    const team = await ownTeam.catch((error: unknown) => {
      ownTeam = undefined;
      throw error;
    });
    const { user } = await slack.users.info({ user: slackUserId });
    const isTrusted =
      user &&
      user.team_id === team &&
      !user.deleted &&
      !user.is_bot &&
      !user.is_stranger &&
      (user as { is_external?: boolean }).is_external !== true &&
      user.is_email_confirmed !== false;
    return (isTrusted && user.profile?.email?.toLowerCase()) || null;
  }

  return {
    /** Who is using Slack, with the role they have right now. Throws when they have no Cadence account. */
    async actor(slackUserId: string): Promise<Actor> {
      const email = await emails(slackUserId, () => emailOf(slackUserId));
      const [actor] = email
        ? await db
            .select({ id: users.id, name: users.name, email: users.email, role: users.role })
            .from(users)
            .where(sql`lower(${users.email}) = ${email}`)
        : [];
      if (!actor) {
        throw forbidden('No Cadence account uses your Slack email address. Ask an admin to add you with that address.');
      }
      return actor;
    },

    /** Null when nobody in the workspace uses this email. */
    slackId: (email: string): Promise<string | null> =>
      slackIds(email.toLowerCase(), async () => {
        try {
          const { user } = await slack.users.lookupByEmail({ email });
          return user?.id && !user.deleted ? user.id : null;
        } catch (error) {
          if (slackErrorCode(error) === 'users_not_found') return null;
          throw error;
        }
      }),
  };
}
export type People = ReturnType<typeof createPeople>;

/** Slack's own name for what went wrong, such as "not_in_channel". */
export function slackErrorCode(error: unknown): string | undefined {
  return (error as { data?: { error?: string } } | null)?.data?.error;
}

function createCache<T>() {
  const entries = new Map<string, { value: T; until: number }>();
  return async (key: string, load: () => Promise<T>): Promise<T> => {
    const now = Date.now();
    const cached = entries.get(key);
    if (cached && cached.until > now) return cached.value;
    for (const [k, entry] of entries) if (entry.until <= now) entries.delete(k);
    const value = await load();
    entries.set(key, { value, until: now + cacheMs });
    return value;
  };
}
