export const taskKeyPrefix = 'CAD-';

export const taskKey = (number: number) => `${taskKeyPrefix}${number}`;

/** The number in an exact key like CAD-147, or null when it isn't one. */
export function taskNumberOf(key: string): number | null {
  const match = new RegExp(`^${taskKeyPrefix}(\\d{1,9})$`, 'i').exec(key);
  return match ? Number(match[1]) : null;
}

/** The first task key inside a branch name or a title, such as cad-147-delivery-otp-check. */
export function findTaskKey(text: string): string | null {
  const match = new RegExp(`(?<![a-z0-9])${taskKeyPrefix}(\\d{1,9})(?![a-z0-9])`, 'i').exec(text);
  return match ? taskKey(Number(match[1])) : null;
}
