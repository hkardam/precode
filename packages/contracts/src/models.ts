import { z } from 'zod';
import { projectRoleSchema, rhythmSchema, taskStatusSchema } from './enums.ts';
import { boardColumnSchema, moveBlockSchema } from './moves.ts';
import { sectionsSchema } from './sections.ts';
import { tagSchema } from './tags.ts';

const timestamp = z.iso.datetime();
export const dateSchema = z.iso.date();

export const userRefSchema = z.object({ id: z.uuid(), name: z.string() });
export type UserRef = z.infer<typeof userRefSchema>;

export const meSchema = userRefSchema.extend({ email: z.string() });
export type Me = z.infer<typeof meSchema>;

export const memberSchema = userRefSchema.extend({
  role: projectRoleSchema,
  /** Only maintainers see addresses. */
  email: z.string().nullable(),
  openTasks: z.number(),
  /** Whether they can be a task's assignee, or its reviewer. */
  can: z.object({ write: z.boolean(), review: z.boolean() }),
});
export type Member = z.infer<typeof memberSchema>;

/** Someone who was invited and has not joined yet. */
export const inviteSchema = z.object({
  id: z.uuid(),
  email: z.string(),
  role: projectRoleSchema,
  invitedBy: userRefSchema,
  expiresAt: timestamp,
});
export type Invite = z.infer<typeof inviteSchema>;

/** People the maintainer already works with join at once. Anyone else gets a link, which is only shown here. */
export const addPersonResultSchema = z.discriminatedUnion('outcome', [
  z.object({ outcome: z.literal('added'), name: z.string() }),
  z.object({ outcome: z.literal('invited'), invite: inviteSchema, url: z.string() }),
]);
export type AddPersonResult = z.infer<typeof addPersonResultSchema>;

/** What the holder of an invite link may know before signing in. */
export const invitePreviewSchema = inviteSchema
  .pick({ email: true, role: true, invitedBy: true })
  .extend({ projectName: z.string() });
export type InvitePreview = z.infer<typeof invitePreviewSchema>;

export const projectSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  client: z.string(),
  description: z.string(),
  repos: z.array(z.string()),
  /** What its tasks can be tagged with. */
  tags: z.array(tagSchema),
  /** The main switch for Cadence. Tasks only have a rhythm while it is on. */
  isCadenceOn: z.boolean(),
  /** Run a diff check after each plan change. Only stored for now. Keeps its value while Cadence is off. */
  checksPlanChanges: z.boolean(),
  taskCounts: z.partialRecord(taskStatusSchema, z.number()),
  /** The signed-in user's role here, and what it allows. */
  role: projectRoleSchema,
  can: z.object({ manage: z.boolean(), createTasks: z.boolean() }),
});
export type Project = z.infer<typeof projectSchema>;

export const taskSummarySchema = z.object({
  key: z.string(),
  title: z.string(),
  description: z.string(),
  status: taskStatusSchema,
  /** The board's columns the signed-in user can't move it to, and why. Any other is fine. */
  blockedMoves: z.partialRecord(boardColumnSchema, moveBlockSchema),
  project: z.object({ id: z.uuid(), name: z.string() }),
  creator: userRefSchema,
  assignee: userRefSchema,
  reviewer: userRefSchema,
  dueOn: dateSchema.nullable(),
  tags: z.array(tagSchema),
  /** Null while Cadence is off in the project. A solution then always needs approval. */
  rhythm: rhythmSchema.nullable(),
  repos: z.array(z.string()),
  branch: z.string().nullable(),
  /** Where the task came from, if it was imported from another tracker. */
  sourceUrl: z.string().nullable(),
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

/** An answer to a note, a comment or a change request. */
export const replySchema = z.object({ id: z.uuid(), author: userRefSchema, text: z.string(), createdAt: timestamp });
export type Reply = z.infer<typeof replySchema>;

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
  replies: z.array(replySchema),
  can: z.object({ resolve: z.boolean(), apply: z.boolean() }),
});
export type Note = z.infer<typeof noteSchema>;

/** A change request is what the reviewer wrote when asking for changes. It stays open until someone resolves it. */
export const commentKindSchema = z.enum(['comment', 'change_request']);
export type CommentKind = z.infer<typeof commentKindSchema>;

export const commentSchema = z.object({
  id: z.uuid(),
  kind: commentKindSchema,
  author: userRefSchema,
  text: z.string(),
  createdAt: timestamp,
  /** Change requests only. */
  resolvedAt: timestamp.nullable(),
  replies: z.array(replySchema),
  can: z.object({ resolve: z.boolean() }),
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
  'request_resolved',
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

/** Newest first. */
export const activityPageSchema = z.object({
  entries: z.array(activitySchema.extend({ taskTitle: z.string() })),
  hasMore: z.boolean(),
});
export type ActivityPage = z.infer<typeof activityPageSchema>;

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
    case 'request_resolved':
      return 'resolved a change request';
  }
}

export const openChangeRequests = ({ comments }: Pick<TaskDetail, 'comments'>): Comment[] =>
  comments.filter((comment) => comment.kind === 'change_request' && comment.resolvedAt === null);

/** Decided by the server, so no app has to repeat the permission rules. */
export const taskPermissionsSchema = z.object({
  updateDetails: z.boolean(),
  setRhythm: z.boolean(),
  comment: z.boolean(),
  editSolution: z.boolean(),
  withdraw: z.boolean(),
  addNotes: z.boolean(),
  review: z.boolean(),
  /** Ask Cadence to evaluate the plan. */
  evaluate: z.boolean(),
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
