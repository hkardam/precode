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

/** Whose tasks to show, seen from whoever asks. */
export const peopleFilterSchema = z.enum(['everyone', 'assigned', 'created', 'reviewing']);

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

/** What has to happen before work on a task may start. Chosen by whoever creates it, in projects with Cadence on. */
export const rhythmSchema = z.enum(['free', 'plan', 'review']);
export type Rhythm = z.infer<typeof rhythmSchema>;

export const rhythmLabels: Record<Rhythm, string> = { free: 'Free', plan: 'Plan', review: 'Review' };

export const rhythmDescriptions: Record<Rhythm, string> = {
  free: 'Work can start at any time',
  plan: 'A solution must be submitted before work starts',
  review: 'A solution must be submitted and approved before work starts',
};

export const statusLabels: Record<TaskStatus, string> = {
  open: 'Awaiting solution',
  draft: 'Draft',
  submitted: 'Submitted',
  changes: 'Changes requested',
  approved: 'Approved',
  in_progress: 'In progress',
  done: 'Done',
};
