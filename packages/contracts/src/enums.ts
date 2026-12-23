import { z } from 'zod';

export const roleSchema = z.enum(['admin', 'lead', 'developer', 'guest']);
export type Role = z.infer<typeof roleSchema>;

export const roleLabels: Record<Role, string> = {
  admin: 'Admin',
  lead: 'Lead/Reviewer',
  developer: 'Developer',
  guest: 'Guest',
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
