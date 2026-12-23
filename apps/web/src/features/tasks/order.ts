import type { TaskStatus, TaskSummary } from '@cadence/contracts';

const urgency: Record<TaskStatus, number> = {
  changes: 0,
  open: 1,
  draft: 2,
  submitted: 3,
  approved: 4,
  in_progress: 5,
  done: 6,
};

/** What's blocked comes first, then whatever is due soonest. Tasks without a date go last. */
export function byUrgency(a: TaskSummary, b: TaskSummary): number {
  return urgency[a.status] - urgency[b.status] || (a.dueOn ?? '9999').localeCompare(b.dueOn ?? '9999');
}
