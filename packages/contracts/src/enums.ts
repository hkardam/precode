import { z } from 'zod';

/** What someone may do in one project, from most to least. Nobody has a role outside projects. */
export const projectRoleSchema = z.enum(['maintainer', 'reviewer', 'developer', 'guest']);
export type ProjectRole = z.infer<typeof projectRoleSchema>;

export const projectRoleLabels: Record<ProjectRole, string> = {
  maintainer: 'Maintainer',
  reviewer: 'Reviewer',
  developer: 'Developer',
  guest: 'Guest',
};

export const projectRoleDescriptions: Record<ProjectRole, string> = {
  maintainer: 'Manages people and roles, and can approve any solution except their own',
  reviewer: 'Approves solutions they are asked to review, and can do everything a developer can',
  developer: 'Creates tasks and writes solutions',
  guest: 'Reads and comments',
};

export const taskStatusSchema = z.enum([
  'open',
  'draft',
  'submitted',
  'changes',
  'approved',
  'in_progress',
  'done',
]);
export type TaskStatus = z.infer<typeof taskStatusSchema>;

export const statusLabels: Record<TaskStatus, string> = {
  open: 'Awaiting solution',
  draft: 'Draft',
  submitted: 'Submitted',
  changes: 'Changes requested',
  approved: 'Approved',
  in_progress: 'In progress',
  done: 'Done',
};
