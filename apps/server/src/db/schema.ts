import {
  activityKindSchema,
  noteKindSchema,
  projectRoleSchema,
  taskStatusSchema,
  tokenScopeSchema,
  type Section,
} from '@cadence/contracts';
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

const values = <T extends string>(options: readonly T[]) => options as [T, ...T[]];

export const projectRoleEnum = pgEnum('project_role', values(projectRoleSchema.options));
export const taskStatusEnum = pgEnum('task_status', values(taskStatusSchema.options));
export const noteKindEnum = pgEnum('note_kind', values(noteKindSchema.options));
export const tokenScopeEnum = pgEnum('token_scope', values(tokenScopeSchema.options));
export const activityKindEnum = pgEnum('activity_kind', values(activityKindSchema.options));

const id = () => uuid().primaryKey().defaultRandom();
const at = () => timestamp({ withTimezone: true });
const createdAt = () => at().notNull().defaultNow();

export const users = pgTable(
  'users',
  {
    id: id(),
    name: text().notNull(),
    email: text().notNull(),
    passwordHash: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('users_email_key').on(sql`lower(${t.email})`)],
);

export const sessions = pgTable(
  'sessions',
  {
    /** SHA-256 of the cookie, so a leaked database cannot be used to sign in. */
    tokenHash: text().primaryKey(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: at().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

/** For the command line and GitLab CI. Browsers use sessions. */
export const apiTokens = pgTable(
  'api_tokens',
  {
    id: id(),
    /** SHA-256 of the token, as for sessions. */
    tokenHash: text().notNull().unique(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    scope: tokenScopeEnum().notNull(),
    lastUsedAt: at(),
    expiresAt: at().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId)],
);

export const projects = pgTable('projects', {
  id: id(),
  name: text().notNull(),
  client: text().notNull().default(''),
  description: text().notNull().default(''),
  repos: text().array().notNull().default([]),
  createdAt: createdAt(),
});

/** Who belongs to a project. Everything in a project is invisible to everyone else. */
export const projectMembers = pgTable(
  'project_members',
  {
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: projectRoleEnum().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.userId] }), index().on(t.userId)],
);

export const invites = pgTable(
  'invites',
  {
    id: id(),
    /** SHA-256 of the secret in the link. */
    tokenHash: text().notNull().unique(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    /** In lower case. Only an account with this address can accept. */
    email: text().notNull(),
    role: projectRoleEnum().notNull(),
    invitedById: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    expiresAt: at().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex().on(t.projectId, t.email)],
);

/** The Slack channel that hears about a project. */
export const slackChannels = pgTable('slack_channels', {
  projectId: uuid()
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  channelId: text().notNull(),
  createdAt: createdAt(),
});

export const tasks = pgTable(
  'tasks',
  {
    /** Shown as CAD-<number>. See task-key.ts in contracts. */
    number: integer().primaryKey().generatedByDefaultAsIdentity(),
    title: text().notNull(),
    description: text().notNull().default(''),
    status: taskStatusEnum().notNull().default('open'),
    projectId: uuid()
      .notNull()
      .references(() => projects.id),
    creatorId: uuid()
      .notNull()
      .references(() => users.id),
    assigneeId: uuid()
      .notNull()
      .references(() => users.id),
    reviewerId: uuid()
      .notNull()
      .references(() => users.id),
    dueOn: date(),
    labels: text().array().notNull().default([]),
    repos: text().array().notNull().default([]),
    branch: text(),
    sections: jsonb().$type<Section[]>().notNull().default([]),
    version: integer().notNull().default(0),
    savedAt: at(),
    submittedAt: at(),
    submittedById: uuid().references(() => users.id),
    approvedAt: at(),
    approvedById: uuid().references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.projectId),
    index().on(t.assigneeId, t.status),
    index().on(t.reviewerId, t.status),
    check('reviewer_is_not_assignee', sql`${t.reviewerId} <> ${t.assigneeId}`),
  ],
);

const taskNumber = () =>
  integer()
    .notNull()
    .references(() => tasks.number, { onDelete: 'cascade' });

export const notes = pgTable(
  'notes',
  {
    id: id(),
    taskNumber: taskNumber(),
    sectionId: text().notNull(),
    /** Kept so a note still makes sense after its section is deleted. */
    sectionTitle: text().notNull(),
    kind: noteKindEnum().notNull(),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    text: text().notNull(),
    proposed: text(),
    /** The section's text when the note was closed. Open notes compare with the current text. */
    before: text(),
    resolvedAt: at(),
    applied: boolean().notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.taskNumber)],
);

export const noteReplies = pgTable(
  'note_replies',
  {
    id: id(),
    noteId: uuid()
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    text: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.noteId)],
);

export const comments = pgTable(
  'comments',
  {
    id: id(),
    taskNumber: taskNumber(),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    text: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.taskNumber)],
);

export const activity = pgTable(
  'activity',
  {
    id: id(),
    taskNumber: taskNumber(),
    actorId: uuid()
      .notNull()
      .references(() => users.id),
    kind: activityKindEnum().notNull(),
    detail: text(),
    /** clock_timestamp, not now(), so entries written in one transaction keep their order. */
    createdAt: at().notNull().default(sql`clock_timestamp()`),
  },
  (t) => [index().on(t.taskNumber), index().on(t.createdAt)],
);

/** Events waiting to be sent to chat. Rows are deleted once everyone has been told. */
export const outbox = pgTable(
  'outbox',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    activityId: uuid().references(() => activity.id, { onDelete: 'cascade' }),
    commentId: uuid().references(() => comments.id, { onDelete: 'cascade' }),
    /** Who already got the message, so a retry skips them. */
    sentTo: text().array().notNull().default([]),
    attempts: integer().notNull().default(0),
    availableAt: at().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.availableAt), check('one_source', sql`num_nonnulls(${t.activityId}, ${t.commentId}) = 1`)],
);
