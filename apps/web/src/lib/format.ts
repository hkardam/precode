export function timeAgo(iso: string, now = Date.now()): string {
  const seconds = (now - Date.parse(iso)) / 1000;
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)}h ago`;
  const days = Math.floor(seconds / 86_400);
  return days === 1 ? 'yesterday' : `${days}d ago`;
}

export const clockTime = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

// Formatted separately because browsers disagree on the punctuation between them.
const dayName = new Intl.DateTimeFormat('en-GB', { weekday: 'short' });
const monthName = new Intl.DateTimeFormat('en-GB', { month: 'short' });

/** Due dates are calendar days, so they are compared in the reader's own time zone. */
export function dueLabel(dueOn: string | null, isDone = false, today = new Date()): string {
  if (!dueOn) return 'no due date';
  const due = new Date(`${dueOn}T00:00:00`);
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const days = Math.round((due.getTime() - start.getTime()) / 86_400_000);
  const label = `${dayName.format(due)} ${due.getDate()} ${monthName.format(due)}`;
  if (days < 0 && !isDone) return `overdue · ${label}`;
  if (days === 0) return 'due today';
  if (days === 1) return 'due tomorrow';
  return `due ${label}`;
}

/** For headings above what happened on a day. */
export function dayLabel(day: string, today = new Date()): string {
  if (day === isoDay(today)) return 'Today';
  if (day === isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1))) return 'Yesterday';
  const date = new Date(`${day}T00:00:00`);
  const year = date.getFullYear() === today.getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${dayName.format(date)} ${date.getDate()} ${monthName.format(date)}${year}`;
}

export function isoDay(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export const splitList = (text: string) =>
  text
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
