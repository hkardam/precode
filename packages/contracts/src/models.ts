import { z } from 'zod';
import { roleSchema, taskStatusSchema } from './enums.ts';
import { sectionsSchema } from './sections.ts';

const timestamp = z.iso.datetime();
export const dateSchema = z.iso.date();

export const userRefSchema = z.object({ id: z.uuid(), name: z.string() });
export type UserRef = z.infer<typeof userRefSchema>;

export const meSchema = userRefSchema.extend({ email: z.string(), role: roleSchema });
export type Me = z.infer<typeof meSchema>;

export const memberSchema = userRefSchema.extend({
  role: roleSchema,
  capacity: z.number(),
  openTasks: z.number(),
});
export type Member = z.infer<typeof memberSchema>;

export const projectSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  client: z.string(),
  description: z.string(),
  repos: z.array(z.string()),
  taskCounts: z.partialRecord(taskStatusSchema, z.number()),
});
export type Project = z.infer<typeof projectSchema>;

export const taskSummarySchema = z.object({
  key: z.string(),
  title: z.string(),
  description: z.string(),
  status: taskStatusSchema,
  project: z.object({ id: z.uuid(), name: z.string() }),
  creator: userRefSchema,
  assignee: userRefSchema,
  reviewer: userRefSchema,
  dueOn: dateSchema.nullable(),
  labels: z.array(z.string()),
  repos: z.array(z.string()),
  branch: z.string().nullable(),
  createdAt: timestamp,
  submittedAt: timestamp.nullable(),
  approvedAt: timestamp.nullable(),
  approvedBy: userRefSchema.nullable(),
  /** What the signed-in user should do next, if anything. */
  nextStep: z.enum(['write', 'review']).nullable(),
});
export type TaskSummary = z.infer<typeof taskSummarySchema>;

export const noteKindSchema = z.enum(['question', 'suggestion']);
export type NoteKind = z.infer<typeof noteKindSchema>;

export const noteSchema = z.object({
  id: z.uuid(),
  sectionId: z.string(),
  sectionTitle: z.string(),
  kind: noteKindSchema,
  author: userRefSchema,
  text: z.string(),
  /** Suggestions only: the replacement text, and what it replaces. */
  proposed: z.string().nullable(),
  before: z.string().nullable(),
  createdAt: timestamp,
  resolved: z.enum(['resolved', 'applied']).nullable(),
  replies: z.array(
    z.object({ id: z.uuid(), author: userRefSchema, text: z.string(), createdAt: timestamp }),
  ),
  can: z.object({ resolve: z.boolean(), apply: z.boolean() }),
});
export type Note = z.infer<typeof noteSchema>;

export const commentSchema = z.object({
  id: z.uuid(),
  author: userRefSchema,
  text: z.string(),
  createdAt: timestamp,
});
export type Comment = z.infer<typeof commentSchema>;

export const activityKindSchema = z.enum([
  'created',
  'assigned',
  'reviewer_changed',
  'details_changed',
  'solution_started',
  'submitted',
  'withdrawn',
  'changes_requested',
  'approved',
  'approval_revoked',
  'started',
  'done',
  'question_asked',
  'change_suggested',
  'note_resolved',
  'suggestion_applied',
]);
export type ActivityKind = z.infer<typeof activityKindSchema>;

export const activitySchema = z.object({
  id: z.uuid(),
  taskKey: z.string(),
  actor: userRefSchema,
  kind: activityKindSchema,
  detail: z.string().nullable(),
  createdAt: timestamp,
});
export type Activity = z.infer<typeof activitySchema>;

/** Reads after the actor's name: "Neha S. approved the solution". Shared by the web app and bots. */
export function describeActivity(activity: Pick<Activity, 'kind' | 'detail'>): string {
  const on = activity.detail ? ` on “${activity.detail}”` : '';
  switch (activity.kind) {
    case 'created':
      return 'created the task';
    case 'assigned':
      return `assigned ${activity.detail}`;
    case 'reviewer_changed':
      return `made ${activity.detail} the reviewer`;
    case 'details_changed':
      return `changed the ${activity.detail}`;
    case 'solution_started':
      return 'started writing the solution';
    case 'submitted':
      return 'submitted the solution for review';
    case 'withdrawn':
      return 'withdrew the solution to edit it';
    case 'changes_requested':
      return 'requested changes';
    case 'approved':
      return 'approved the solution. It is ready for agents.';
    case 'approval_revoked':
      return 'revoked the approval';
    case 'started':
      return `started work on ${activity.detail}`;
    case 'done':
      return 'marked the task done';
    case 'question_asked':
      return `asked a question${on}`;
    case 'change_suggested':
      return `suggested a change${on}`;
    case 'note_resolved':
      return `resolved a note${on}`;
    case 'suggestion_applied':
      return `applied a suggestion${on}`;
  }
}

/** Decided by the server, so no app has to repeat the permission rules. */
export const taskPermissionsSchema = z.object({
  updateDetails: z.boolean(),
  comment: z.boolean(),
  editSolution: z.boolean(),
  withdraw: z.boolean(),
  addNotes: z.boolean(),
  review: z.boolean(),
  revoke: z.boolean(),
  start: z.boolean(),
  finish: z.boolean(),
});
export type TaskPermissions = z.infer<typeof taskPermissionsSchema>;

export const taskDetailSchema = taskSummarySchema.extend({
  sections: sectionsSchema,
  /** Goes up on every solution save. Sent back when saving, submitting and reviewing. */
  version: z.number(),
  savedAt: timestamp.nullable(),
  notes: z.array(noteSchema),
  comments: z.array(commentSchema),
  activity: z.array(activitySchema),
  can: taskPermissionsSchema,
});
export type TaskDetail = z.infer<typeof taskDetailSchema>;

export const dashboardSchema = z.object({
  toWrite: z.array(taskSummarySchema),
  toReview: z.array(taskSummarySchema),
  mine: z.array(taskSummarySchema),
  ready: z.array(taskSummarySchema),
  activity: z.array(activitySchema),
});
export type Dashboard = z.infer<typeof dashboardSchema>;

/** A full token acts as its owner. A check token can only run the merge request check. */
export const tokenScopeSchema = z.enum(['full', 'check']);
export type TokenScope = z.infer<typeof tokenScopeSchema>;

export const tokenSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  scope: tokenScopeSchema,
  owner: userRefSchema,
  createdAt: timestamp,
  lastUsedAt: timestamp.nullable(),
  expiresAt: timestamp,
});
export type Token = z.infer<typeof tokenSchema>;

/** The only response that ever contains the token itself. */
export const newTokenSchema = tokenSchema.extend({ secret: z.string() });
export type NewToken = z.infer<typeof newTokenSchema>;

export const checkResultSchema = z.object({
  outcome: z.enum(['passed', 'warning', 'failed']),
  task: z.object({ key: z.string(), title: z.string(), status: taskStatusSchema }).nullable(),
  findings: z.array(z.object({ level: z.enum(['error', 'warning']), message: z.string() })),
});
export type CheckResult = z.infer<typeof checkResultSchema>;
