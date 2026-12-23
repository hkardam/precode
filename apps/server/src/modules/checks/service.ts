import {
  statusLabels,
  taskNumberOf,
  type checkSchema,
  type CheckResult,
  type TaskStatus,
} from '@cadence/contracts';
import { eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { tasks } from '../../db/schema.ts';
import type { Actor } from '../tasks/policy.ts';
import { findTasks } from '../tasks/repository.ts';

type Finding = CheckResult['findings'][number];

const approvedStatuses: TaskStatus[] = ['approved', 'in_progress', 'done'];

/** Decides whether a merge request may go ahead. The command line only reports the answer. */
export async function checkChange(
  db: Db,
  actor: Actor,
  { taskKey, repo }: z.output<typeof checkSchema>,
): Promise<CheckResult> {
  if (taskKey === null) {
    return result(null, [
      {
        level: 'warning',
        message: 'No task is linked to this change. Put its key, like CAD-123, in the branch name or the title.',
      },
    ]);
  }

  const number = taskNumberOf(taskKey);
  const [task] = number === null ? [] : await findTasks(db, actor, eq(tasks.number, number));
  if (!task) {
    // Named, because in CI this is whoever made the token, and the fix may be to add them to the project.
    return result(null, [{ level: 'error', message: `There is no task ${taskKey} in ${actor.name}’s projects.` }]);
  }

  const findings: Finding[] = [];
  if (!approvedStatuses.includes(task.status)) {
    findings.push({
      level: 'error',
      message: `The solution is not approved yet. Its status is “${statusLabels[task.status]}”.`,
    });
  }
  if (repo && task.repos.length && !task.repos.some((name) => sameRepo(name, repo))) {
    findings.push({ level: 'warning', message: `The task covers ${task.repos.join(', ')}, not ${repo}.` });
  }
  return result({ key: task.key, title: task.title, status: task.status }, findings);
}

function result(task: CheckResult['task'], findings: Finding[]): CheckResult {
  const has = (level: Finding['level']) => findings.some((finding) => finding.level === level);
  return { outcome: has('error') ? 'failed' : has('warning') ? 'warning' : 'passed', task, findings };
}

/** Projects may list a repo as "delivery-api" or with its group, "shop/delivery-api". */
function sameRepo(a: string, b: string): boolean {
  const [x, y] = [a.toLowerCase(), b.toLowerCase()];
  return x === y || x.endsWith(`/${y}`) || y.endsWith(`/${x}`);
}
