import type { Role, TaskPermissions, TaskStatus } from '@cadence/contracts';

export interface Actor {
  id: string;
  name: string;
  email: string;
  role: Role;
}

export interface TaskFacts {
  status: TaskStatus;
  creatorId: string;
  assigneeId: string;
  reviewerId: string;
  submittedById: string | null;
}

export const canReviewRole = (role: Role) => role === 'admin' || role === 'lead';
export const canWorkRole = (role: Role) => role !== 'guest';

/** Every rule about who may do what, in one place. The web app, bots and CLI all go through this. */
export function permissionsFor(task: TaskFacts, actor: Actor): TaskPermissions {
  const isMember = canWorkRole(actor.role);
  const isAssignee = isMember && actor.id === task.assigneeId;

  // Checking the submitter as well stops someone reassigning their own submission to approve it.
  const isAuthor = actor.id === task.assigneeId || actor.id === task.submittedById;
  const isReviewer =
    canReviewRole(actor.role) && !isAuthor && (actor.id === task.reviewerId || actor.id === task.creatorId);

  return {
    updateDetails: isMember,
    comment: true,
    editSolution: isAssignee && ['open', 'draft', 'changes'].includes(task.status),
    withdraw: isAssignee && task.status === 'submitted',
    addNotes:
      (isReviewer || (actor.role === 'admin' && !isAuthor)) && ['submitted', 'changes'].includes(task.status),
    review: isReviewer && task.status === 'submitted',
    revoke: isReviewer && task.status === 'approved',
    start: isAssignee && task.status === 'approved',
    finish: (isAssignee || isReviewer) && task.status === 'in_progress',
  };
}
