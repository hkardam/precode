import { statusLabels, type TaskPermissions } from '@cadence/contracts';
import { conflict, forbidden } from '../../lib/errors.ts';
import { permissionsFor, type ProjectActor } from './policy.ts';
import { allStatuses, type TaskRow } from './repository.ts';

/** Tells "you may not do this" apart from "you could have, but the task has moved on". */
export function assertCan(task: TaskRow, actor: ProjectActor, permission: keyof TaskPermissions, action: string): void {
  if (permissionsFor(task, actor)[permission]) return;
  const allowedInAnotherStatus = allStatuses.some(
    (status) => permissionsFor({ ...task, status, approvedAt: new Date() }, actor)[permission],
  );
  if (allowedInAnotherStatus) {
    throw conflict('wrong_status', `You can't ${action} while the task is “${statusLabels[task.status]}”.`);
  }
  throw forbidden(`You don't have permission to ${action}.`);
}

export function assertVersion(task: TaskRow, version: number): void {
  if (task.version !== version) {
    throw conflict('stale_version', 'The solution changed since you opened it. Reload to see the latest version.');
  }
}
