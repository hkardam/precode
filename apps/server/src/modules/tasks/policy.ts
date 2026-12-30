import {
  isSectionEmpty,
  type BoardColumn,
  type LinkAccess,
  type MoveBlock,
  type ProjectRole,
  type Rhythm,
  type Section,
  type TaskPermissions,
  type TaskStatus,
} from '@cadence/contracts';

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
  /** Set by an approval only, and cleared when the solution can change again. */
  approvedAt: Date | string | null;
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
export const mayStart = (task: Pick<TaskFacts, 'status' | 'rhythm' | 'isCadenceOn' | 'approvedAt'>) => {
  const rhythm = rhythmOf(task);
  // A task can also be dragged to "ready", which approves nothing.
  return startableStatuses[rhythm].includes(task.status) && (rhythm !== 'review' || task.approvedAt !== null);
};

const rhythmOf = (task: Pick<TaskFacts, 'rhythm' | 'isCadenceOn'>): Rhythm => (task.isCadenceOn ? task.rhythm : 'review');

export const isBeforeReview = (status: TaskStatus) => ['open', 'draft', 'changes'].includes(status);

export const hasStarted = (status: TaskStatus) => status === 'in_progress' || status === 'done';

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
    editSolution: isAssignee && isBeforeReview(task.status),
    withdraw: isAssignee && task.status === 'submitted',
    addNotes: isReviewer && ['submitted', 'changes'].includes(task.status),
    review: isReviewer && task.status === 'submitted',
    evaluate: task.isCadenceOn && isWorker && task.status === 'submitted',
    revoke: isReviewer && task.status === 'approved',
    start: isAssignee && mayStart(task),
    finish: (isAssignee || isReviewer) && task.status === 'in_progress',
  };
}

export const columnOf = (status: TaskStatus): BoardColumn => (status === 'changes' ? 'draft' : status);

/** Why someone can't move a task to a column of the board, or null if they can. */
export function moveBlock(
  task: TaskFacts & { sections: Section[] },
  actor: ProjectActor,
  target: BoardColumn,
): MoveBlock | null {
  const isInvolved = [task.assigneeId, task.creatorId, task.reviewerId].includes(actor.id);
  if (!canWorkRole(actor.role) || !(isInvolved || canManageRole(actor.role))) return 'people';
  if (target === columnOf(task.status)) return null;

  const rhythm = rhythmOf(task);
  if (rhythm === 'free') return null;
  switch (target) {
    case 'open':
    case 'draft':
      return null;
    case 'submitted':
      if (isBeforeReview(task.status) && actor.id !== task.assigneeId) return 'assignee';
      return task.sections.every(isSectionEmpty) ? 'solution' : null;
    case 'approved':
    case 'in_progress':
    case 'done':
      if (task.approvedAt !== null) return null;
      if (target !== 'approved' && hasStarted(task.status)) return null;
      if (rhythm === 'review') return 'approval';
      return hasStarted(task.status) || ['submitted', 'approved'].includes(task.status) ? null : 'submission';
  }
}
