import {
  activityKindSchema,
  agentNameSchema,
  agentRunStatusSchema,
  chatMessageSchema,
  botModeSchema,
  channelKindSchema,
  linkAccessSchema,
  commentKindSchema,
  noteKindSchema,
  projectRoleSchema,
  rhythmSchema,
  ruleKindSchema,
  taskStatusSchema,
  tokenScopeSchema,
  trackerProviderSchema,
  type AgentSource,
  type RuleKind,
  type Section,
  type Tag,
  type ViewConfig,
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
  type AnyPgColumn,
} from 'drizzle-orm/pg-core';

const values = <T extends string>(options: readonly T[]) => options as [T, ...T[]];

export const projectRoleEnum = pgEnum('project_role', values(projectRoleSchema.options));
export const taskStatusEnum = pgEnum('task_status', values(taskStatusSchema.options));
export const rhythmEnum = pgEnum('rhythm', values(rhythmSchema.options));
export const noteKindEnum = pgEnum('note_kind', values(noteKindSchema.options));
export const commentKindEnum = pgEnum('comment_kind', values(commentKindSchema.options));
export const tokenScopeEnum = pgEnum('token_scope', values(tokenScopeSchema.options));
export const activityKindEnum = pgEnum('activity_kind', values(activityKindSchema.options));

export const agentNameEnum = pgEnum('agent_name', values(agentNameSchema.options));
export const agentRunStatusEnum = pgEnum('agent_run_status', values(agentRunStatusSchema.options));
export const botModeEnum = pgEnum('bot_mode', values(botModeSchema.options));
export const channelKindEnum = pgEnum('channel_kind', values(channelKindSchema.options));
export const linkAccessEnum = pgEnum('link_access', values(linkAccessSchema.options));
export const chatRoleEnum = pgEnum('chat_role', values(chatMessageSchema.shape.role.options));
export const ruleKindEnum = pgEnum('rule_kind', values(ruleKindSchema.options));
export const trackerProviderEnum = pgEnum('tracker_provider', values(trackerProviderSchema.options));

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
  botMode: botModeEnum().notNull().default('auto_remind'),
  remindHour: integer().notNull().default(9),
  timeZone: text().notNull().default('UTC'),
  /** What its tasks can be tagged with. */
  tags: jsonb().$type<Tag[]>().notNull().default([]),
  /** Whether the project works with Cadence at all. Tasks only have a rhythm while it is on. */
  isCadenceOn: boolean().notNull().default(true),
  /** Whether each change of a plan is followed by a diff check. Only stored for now. */
  checksPlanChanges: boolean().notNull().default(false),
  /** The project's own calendar day, so a reminder goes out once a day. */
  lastRemindedOn: date(),
  createdAt: createdAt(),
});

/** A project's instructions for Cadence. Without a row, none are set. */
export const projectPrompts = pgTable('project_prompts', {
  projectId: uuid()
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  personality: text().notNull(),
  replies: text().notNull(),
  protocol: text().notNull(),
});

/** Someone's chats with the assistant. Nobody else can see them. */
export const conversations = pgTable(
  'conversations',
  {
    id: id(),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text().notNull(),
    updatedAt: at().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.userId, t.updatedAt)],
);

/** Always saved as a question with its answer. */
export const conversationMessages = pgTable(
  'conversation_messages',
  {
    /** Also the order. */
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    conversationId: uuid()
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    role: chatRoleEnum().notNull(),
    text: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.conversationId, t.id)],
);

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

/** Chat channels reached through a webhook address. Whoever has the address can post, so it is sealed (lib/seal.ts). */
export const channels = pgTable(
  'channels',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    kind: channelKindEnum().notNull(),
    name: text().notNull(),
    webhookSealed: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.projectId)],
);

/** A Google calendar that Cadence made for a project and keeps filled with due dates. */
export const calendars = pgTable('calendars', {
  projectId: uuid()
    .primaryKey()
    .references(() => projects.id, { onDelete: 'cascade' }),
  connectedById: uuid()
    .notNull()
    .references(() => users.id),
  calendarId: text().notNull(),
  refreshTokenSealed: text().notNull(),
  syncedAt: at(),
  problem: text(),
  createdAt: createdAt(),
});

/** What the calendar shows now. Kept apart from tasks, so an event can still be removed after its task is gone. */
export const calendarEvents = pgTable(
  'calendar_events',
  {
    projectId: uuid()
      .notNull()
      .references(() => calendars.projectId, { onDelete: 'cascade' }),
    taskNumber: integer().notNull(),
    content: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.taskNumber] })],
);

export const trackers = pgTable(
  'trackers',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    provider: trackerProviderEnum().notNull(),
    path: text().notNull(),
    tokenSealed: text(),
    importedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('trackers_repo_key').on(t.projectId, t.provider, sql`lower(${t.path})`)],
);

/** Folders of a project's documents. The top level has no row. */
export const folders = pgTable(
  'folders',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    parentId: uuid().references((): AnyPgColumn => folders.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    createdAt: createdAt(),
  },
  // At the top level the project stands in for the folder, because nulls never count as equal.
  (t) => [
    uniqueIndex('folders_name_key').on(sql`coalesce(${t.parentId}, ${t.projectId})`, sql`lower(${t.name})`),
    index().on(t.projectId),
  ],
);

/** The ending of the name says what type it is. */
export const documents = pgTable(
  'documents',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    folderId: uuid().references(() => folders.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** The current one. Its text is in document_versions. */
    version: integer().notNull().default(1),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    updatedById: uuid()
      .notNull()
      .references(() => users.id),
    updatedAt: at().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex('documents_name_key').on(sql`coalesce(${t.folderId}, ${t.projectId})`, sql`lower(${t.name})`),
    index().on(t.projectId),
    index().on(t.folderId),
  ],
);

/** Every text a document has had, the current one included. */
export const documentVersions = pgTable(
  'document_versions',
  {
    documentId: uuid()
      .notNull()
      .references(() => documents.id, { onDelete: 'cascade' }),
    version: integer().notNull(),
    content: text().notNull(),
    savedById: uuid()
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.documentId, t.version] })],
);

/** Coding rules and skills of a project, each a Markdown file. */
export const rules = pgTable(
  'rules',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    kind: ruleKindEnum().notNull(),
    name: text().notNull(),
    content: text().notNull(),
    /** The repos it is for, by the project's names. Empty is all. Those the project removed stay. */
    repos: text().array().notNull().default([]),
    /** Goes up with every save. Earlier texts are not kept. */
    version: integer().notNull().default(1),
    updatedById: uuid()
      .notNull()
      .references(() => users.id),
    updatedAt: at().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('rules_name_key').on(t.projectId, t.kind, t.name)],
);

export interface RuleFile {
  kind: RuleKind;
  name: string;
  content: string;
}

/** Copies of a project's rules and skills that someone saved to use again. Only they see them. */
export const ruleTemplates = pgTable(
  'rule_templates',
  {
    id: id(),
    ownerId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    description: text().notNull(),
    files: jsonb().$type<RuleFile[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex('rule_templates_name_key').on(t.ownerId, sql`lower(${t.name})`)],
);

/** Whiteboards. */
export const boards = pgTable(
  'boards',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    /** A JSON array of Excalidraw shapes. Not jsonb, which refuses some text that people can type. */
    elements: text().notNull().default('[]'),
    /** What the board's link lets people do. All three are null while there is no link. */
    linkAccess: linkAccessEnum(),
    /** SHA-256 of the secret in the link, to find the board with. */
    linkHash: text().unique(),
    /** The secret itself, sealed (lib/seal.ts), so the link can be shown again. */
    linkSealed: text(),
    createdById: uuid()
      .notNull()
      .references(() => users.id),
    updatedAt: at().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.projectId),
    check('link_is_whole', sql`num_nonnulls(${t.linkAccess}, ${t.linkHash}, ${t.linkSealed}) in (0, 3)`),
  ],
);

/** People who opened a board with its current link. A new link starts with nobody. */
export const boardGuests = pgTable(
  'board_guests',
  {
    boardId: uuid()
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    /** Set for people who may not use this link again. */
    removedAt: at(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.boardId, t.userId] }), index().on(t.userId)],
);

/** Someone asked a member of the project to come to a board. */
export const boardInvites = pgTable(
  'board_invites',
  {
    id: id(),
    boardId: uuid()
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    userId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    invitedById: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.boardId)],
);

/** Pictures on a whiteboard. Excalidraw names them after their content, so they never change. */
export const boardFiles = pgTable(
  'board_files',
  {
    boardId: uuid()
      .notNull()
      .references(() => boards.id, { onDelete: 'cascade' }),
    fileId: text().notNull(),
    mimeType: text().notNull(),
    dataUrl: text().notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.boardId, t.fileId] })],
);

/** Saved filters for a project's issues. */
export const views = pgTable(
  'views',
  {
    id: id(),
    projectId: uuid()
      .notNull()
      .references(() => projects.id, { onDelete: 'cascade' }),
    ownerId: uuid()
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text().notNull(),
    isShared: boolean().notNull(),
    config: jsonb().$type<ViewConfig>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index().on(t.projectId)],
);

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
    /** The names of project tags. The column is older than those, and kept its name. */
    tags: text('labels').array().notNull().default([]),
    /** Without effect while Cadence is off in the project. */
    rhythm: rhythmEnum().notNull().default('review'),
    repos: text().array().notNull().default([]),
    branch: text(),
    /** The issue this was imported from. */
    sourceUrl: text(),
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
    uniqueIndex().on(t.projectId, t.sourceUrl),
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
    /** Set for replies. Replies have none of their own. */
    parentId: uuid().references((): AnyPgColumn => comments.id, { onDelete: 'cascade' }),
    kind: commentKindEnum().notNull().default('comment'),
    authorId: uuid()
      .notNull()
      .references(() => users.id),
    text: text().notNull(),
    /** Change requests only. */
    resolvedAt: at(),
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

/** Each time an agent worked on a task, with the report it left. */
export const agentRuns = pgTable(
  'agent_runs',
  {
    id: id(),
    agent: agentNameEnum().notNull(),
    taskNumber: taskNumber(),
    /** The version of the solution it read. */
    taskVersion: integer().notNull(),
    startedById: uuid()
      .notNull()
      .references(() => users.id),
    status: agentRunStatusEnum().notNull().default('running'),
    /** What it is doing, in words for people. */
    step: text().notNull(),
    /** Set when it is done. */
    report: text(),
    sources: jsonb().$type<AgentSource[]>().notNull().default([]),
    /** Set when it failed, in words for people. */
    problem: text(),
    startedAt: at().notNull().defaultNow(),
    finishedAt: at(),
  },
  (t) => [
    index().on(t.taskNumber, t.agent, t.startedAt),
    uniqueIndex('agent_runs_one_running').on(t.taskNumber, t.agent).where(sql`${t.status} = 'running'`),
  ],
);

/** Events waiting to be sent to chat. Rows are deleted once everyone has been told. */
export const outbox = pgTable(
  'outbox',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    activityId: uuid().references(() => activity.id, { onDelete: 'cascade' }),
    commentId: uuid().references(() => comments.id, { onDelete: 'cascade' }),
    noteId: uuid().references(() => notes.id, { onDelete: 'cascade' }),
    noteReplyId: uuid().references(() => noteReplies.id, { onDelete: 'cascade' }),
    boardInviteId: uuid().references(() => boardInvites.id, { onDelete: 'cascade' }),
    /** Set for the daily reminder of a project. */
    remindProjectId: uuid().references(() => projects.id, { onDelete: 'cascade' }),
    /** Who already got the message, so a retry skips them. */
    sentTo: text().array().notNull().default([]),
    attempts: integer().notNull().default(0),
    availableAt: at().notNull().defaultNow(),
    createdAt: createdAt(),
  },
  (t) => [
    index().on(t.availableAt),
    check(
      'one_source',
      sql`num_nonnulls(${t.activityId}, ${t.commentId}, ${t.noteId}, ${t.noteReplyId}, ${t.boardInviteId}, ${t.remindProjectId}) = 1`,
    ),
  ],
);
