import { AppError } from '../../lib/errors.ts';

const maxFailures = 10;
const windowMs = 15 * 60 * 1000;

/** Slows down password guessing. Kept in memory, so move it to Postgres before running several servers. */
export function createLoginThrottle(now: () => number = Date.now) {
  const failures = new Map<string, { count: number; resetAt: number }>();

  return {
    check(key: string) {
      const entry = failures.get(key);
      if (entry && entry.resetAt > now() && entry.count >= maxFailures) {
        throw new AppError(429, 'too_many_attempts', 'Too many failed sign-ins. Try again in 15 minutes.');
      }
    },
    fail(key: string) {
      for (const [k, entry] of failures) if (entry.resetAt <= now()) failures.delete(k);
      const entry = failures.get(key) ?? { count: 0, resetAt: now() + windowMs };
      failures.set(key, { ...entry, count: entry.count + 1 });
    },
    succeed(key: string) {
      failures.delete(key);
    },
  };
}
