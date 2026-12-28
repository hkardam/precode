import type { LinkAccess, ProjectRole, TaskPermissions, TaskStatus } from '@cadence/contracts';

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
}

export const canManageRole = (role: ProjectRole) => role === 'maintainer';
export const canReviewRole = (role: ProjectRole) => role === 'maintainer' || role === 'reviewer';
export const canWorkRole = (role: ProjectRole) => role !== 'guest';

/** Whoever created a document can delete it, for as long as they may change documents at all. */
export const documentPermissions = (document: { createdById: string }, actor: ProjectActor) => ({
  edit: canWorkRole(actor.role),
  delete: canManageRole(actor.role) || (canWorkRole(actor.role) && actor.id === document.createdById),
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
    comment: true,
    editSolution: isAssignee && ['open', 'draft', 'changes'].includes(task.status),
    withdraw: isAssignee && task.status === 'submitted',
    addNotes: isReviewer && ['submitted', 'changes'].includes(task.status),
    review: isReviewer && task.status === 'submitted',
    revoke: isReviewer && task.status === 'approved',
    start: isAssignee && task.status === 'approved',
    finish: (isAssignee || isReviewer) && task.status === 'in_progress',
  };
}
