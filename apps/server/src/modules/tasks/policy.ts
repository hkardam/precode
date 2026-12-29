import type { LinkAccess, ProjectRole, Rhythm, TaskPermissions, TaskStatus } from '@cadence/contracts';

export interface Actor {
  id: string;
  name: string;
  email: string;
}

/** Someone acting in one project. Nobody has a role outside projects. */
export interface ProjectActor extends Actor {
  role: ProjectRole;
}

export interface TaskFacts {
  status: TaskStatus;
  creatorId: string;
  assigneeId: string;
  reviewerId: string;
  submittedById: string | null;
  rhythm: Rhythm;
  /** Whether Cadence is on in the task's project. */
  isCadenceOn: boolean;
}

const startableStatuses: Record<Rhythm, TaskStatus[]> = {
  free: ['open', 'draft', 'submitted', 'changes', 'approved'],
  plan: ['submitted', 'approved'],
  review: ['approved'],
};

/** Whether the task's rhythm lets work start now. Without Cadence, every solution needs approval. */
export const mayStart = (task: Pick<TaskFacts, 'status' | 'rhythm' | 'isCadenceOn'>) =>
  startableStatuses[task.isCadenceOn ? task.rhythm : 'review'].includes(task.status);

const hasStarted = (status: TaskStatus) => status === 'in_progress' || status === 'done';

/** Work that was allowed to start may also be merged. */
export const mayMerge = (task: Parameters<typeof mayStart>[0]) => hasStarted(task.status) || mayStart(task);

export const canManageRole = (role: ProjectRole) => role === 'maintainer';
export const canReviewRole = (role: ProjectRole) => role === 'maintainer' || role === 'reviewer';
export const canWorkRole = (role: ProjectRole) => role !== 'guest';

/** Whoever created a document can delete it, for as long as they may change documents at all. */
export const documentPermissions = (document: { createdById: string }, actor: ProjectActor) => ({
  edit: canWorkRole(actor.role),
  delete: canManageRole(actor.role) || (canWorkRole(actor.role) && actor.id === document.createdById),
});

/** Maintainers can tidy up shared views. Nobody else sees a private one. */
export const viewPermissions = (view: { ownerId: string }, actor: ProjectActor) => ({
  edit: actor.id === view.ownerId || canManageRole(actor.role),
});

/** Without a role, someone came by the board's link, and that decides. In the project, only the role counts. */
export function boardPermissions(
  board: { createdById: string; linkAccess: LinkAccess | null },
  actor: Actor,
  role: ProjectRole | null,
) {
  if (!role) {
    return { draw: board.linkAccess === 'draw', rename: false, delete: false, invite: false, share: false };
  }
  const isWorker = canWorkRole(role);
  const owns = canManageRole(role) || (isWorker && actor.id === board.createdById);
  return { draw: isWorker, rename: isWorker, delete: owns, invite: isWorker, share: owns };
}

/** Every rule about who may do what, in one place. The web app, bots and CLI all go through this. */
export function permissionsFor(task: TaskFacts, actor: ProjectActor): TaskPermissions {
  const isWorker = canWorkRole(actor.role);
  const isAssignee = isWorker && actor.id === task.assigneeId;

  // Checking the submitter as well stops someone reassigning their own submission to approve it.
  const isAuthor = actor.id === task.assigneeId || actor.id === task.submittedById;
  // Maintainers can review any task, so work never waits for one person who is away.
  const isReviewer =
    !isAuthor &&
    canReviewRole(actor.role) &&
    (canManageRole(actor.role) || actor.id === task.reviewerId || actor.id === task.creatorId);

  return {
    updateDetails: isWorker,
    // Otherwise an assignee could lift the rule they are held to.
    setRhythm:
      task.isCadenceOn &&
      !hasStarted(task.status) &&
      isWorker &&
      (canManageRole(actor.role) || actor.id === task.creatorId),
    comment: true,
    editSolution: isAssignee && ['open', 'draft', 'changes'].includes(task.status),
    withdraw: isAssignee && task.status === 'submitted',
    addNotes: isReviewer && ['submitted', 'changes'].includes(task.status),
    review: isReviewer && task.status === 'submitted',
    revoke: isReviewer && task.status === 'approved',
    start: isAssignee && mayStart(task),
    finish: (isAssignee || isReviewer) && task.status === 'in_progress',
  };
}
