import { and, eq, lt, lte, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { outbox } from '../../db/schema.ts';
import { noticesFor, receiverKey, type Notice } from './notices.ts';

export interface Messenger {
  name: string;
  /** Resolves when sent, or when it never can be, such as to someone without an account there. Throws to try again. */
  send: (notice: Notice, receiver: string) => Promise<void>;
  /** For apps that reach several places with one notice. Each is then tried and remembered on its own. */
  receivers?: (notice: Notice) => Promise<string[]>;
}

const minute = 60_000;
const maxAge = 24 * 60 * minute;
const maxAttempts = 8;

export interface DeliveryOptions {
  pollMs?: number;
  logError?: (error: unknown) => void;
}

/** Sends queued events until stopped. Safe to run on several servers: each event is taken by one of them. */
export function startDelivery(db: Db, messengers: Messenger[], options: DeliveryOptions = {}) {
  const { pollMs = 1000, logError = console.error } = options;
  const stopping = new AbortController();

  async function loop() {
    while (!stopping.signal.aborted) {
      const delivered = await deliverNext(db, messengers, logError).catch((error: unknown) => {
        logError(error);
        return false;
      });
      if (!delivered) await pause(pollMs, stopping.signal);
    }
  }
  const running = loop();
  return {
    stop: () => {
      stopping.abort();
      return running;
    },
  };
}

/** Handles one event. False when none is due. */
export async function deliverNext(
  db: Db,
  messengers: Messenger[],
  logError: (error: unknown) => void,
): Promise<boolean> {
  // Old news helps nobody, for example after the server was off for a weekend.
  await db.delete(outbox).where(lt(outbox.createdAt, new Date(Date.now() - maxAge)));

  // Taking an event hides it for a while. If this server dies while sending, it comes back by itself.
  const [event] = await db
    .update(outbox)
    .set({ attempts: sql`${outbox.attempts} + 1`, availableAt: new Date(Date.now() + 2 * minute) })
    .where(
      eq(
        outbox.id,
        sql`(${db
          .select({ id: outbox.id })
          .from(outbox)
          .where(lte(outbox.availableAt, sql`now()`))
          .orderBy(outbox.id)
          .limit(1)
          .for('update', { skipLocked: true })})`,
      ),
    )
    .returning();
  if (!event) return false;

  const sentTo = [...event.sentTo];
  try {
    const notices = messengers.length ? await noticesFor(db, event) : [];
    for (const messenger of messengers) {
      for (const notice of notices) {
        for (const receiver of (await messenger.receivers?.(notice)) ?? [receiverKey(notice)]) {
          const key = `${messenger.name}:${receiver}`;
          if (sentTo.includes(key)) continue;
          await messenger.send(notice, receiver);
          // Remembered one by one, so a retry never repeats a message that arrived.
          sentTo.push(key);
          await db.update(outbox).set({ sentTo }).where(eq(outbox.id, event.id));
        }
      }
    }
    await db.delete(outbox).where(eq(outbox.id, event.id));
  } catch (error) {
    logError(error);
    const retryAt = new Date(Date.now() + 2 ** event.attempts * 5000);
    await (event.attempts >= maxAttempts
      ? db.delete(outbox).where(eq(outbox.id, event.id))
      : db
          .update(outbox)
          .set({ availableAt: retryAt })
          .where(and(eq(outbox.id, event.id), eq(outbox.attempts, event.attempts))));
  }
  return true;
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    if (signal.aborted) return resolve();
    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish);
  });
}
