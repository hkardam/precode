import { z } from 'zod';
import { agentStateSchema } from './agents.ts';
import {
  answerEventSchema,
  assistantSchema,
  conversationSchema,
  projectPromptsSchema,
  type AnswerEvent,
  type AskAssistantInput,
  type ProjectPrompts,
} from './assistant.ts';
import {
  boardFileSchema,
  boardLinkPreviewSchema,
  boardSchema,
  boardSharingSchema,
  projectBoardsSchema,
  type BoardFile,
  type CreateBoardInput,
  type InviteToBoardInput,
  type UpdateBoardInput,
  type UpdateLinkInput,
} from './boards.ts';
import {
  documentDetailSchema,
  documentTreeSchema,
  documentVersionDetailSchema,
  documentVersionSchema,
  folderSchema,
  type CreateDocumentInput,
  type CreateFolderInput,
  type RenameFolderInput,
  type SaveDocumentInput,
  type UpdateDocumentInput,
} from './documents.ts';
import {
  importResultSchema,
  integrationsSchema,
  type AddChannelInput,
  type AddTrackerInput,
  type BotSettings,
  type ImportIssuesInput,
} from './integrations.ts';
import {
  activityPageSchema,
  addPersonResultSchema,
  checkResultSchema,
  dashboardSchema,
  invitePreviewSchema,
  inviteSchema,
  meSchema,
  memberSchema,
  newTokenSchema,
  projectSchema,
  taskDetailSchema,
  taskSummarySchema,
  tokenSchema,
} from './models.ts';
import type {
  ActivityQuery,
  AddPersonInput,
  AtVersionInput,
  CheckInput,
  ConfirmProjectInput,
  CreateNoteInput,
  CreateProjectInput,
  CreateTaskInput,
  CreateTokenInput,
  LoginInput,
  MessageInput,
  RequestChangesInput,
  SaveSolutionInput,
  SignUpInput,
  TaskFilter,
  TokenLoginInput,
  UpdateMemberInput,
  UpdateProjectInput,
  UpdateTaskInput,
} from './requests.ts';
import {
  applyRuleTemplateResultSchema,
  ruleDetailSchema,
  ruleSetSchema,
  ruleTemplateSchema,
  type ApplyRuleTemplateInput,
  type CreateRuleInput,
  type CreateRuleTemplateInput,
  type SaveRuleInput,
} from './rules.ts';
import type { MoveTaskInput } from './moves.ts';
import type { AddTagInput, RemoveTagInput, UpdateTagInput } from './tags.ts';
import { savedViewSchema, type CreateViewInput, type UpdateViewInput } from './views.ts';

export const errorSchema = z.object({ error: z.object({ code: z.string(), message: z.string() }) });

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

const offline = () =>
  new ApiError(0, 'offline', 'Could not reach Cadence. Check your connection and try again.');

export interface ClientOptions {
  /** Empty for the web app, which is served from the same origin as the API. */
  baseUrl?: string;
  /** For the command line and bots. The web app uses its session cookie. */
  token?: string;
  fetch?: (url: string, init: RequestInit) => Promise<Response>;
}

export function createClient({
  baseUrl = '',
  token,
  fetch: send = (url, init) => fetch(url, init),
}: ClientOptions = {}) {
  async function open(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<Response> {
    let response: Response;
    try {
      response = await send(`${baseUrl}/api${path}`, {
        method,
        credentials: 'same-origin',
        headers: {
          ...(token && { authorization: `Bearer ${token}` }),
          ...(body !== undefined && { 'content-type': 'application/json' }),
        },
        ...(body !== undefined && { body: JSON.stringify(body) }),
        ...(signal && { signal }),
      });
    } catch {
      throw offline();
    }
    if (!response.ok) {
      const parsed = errorSchema.safeParse(await response.json().catch(() => null));
      if (parsed.success) throw new ApiError(response.status, parsed.data.error.code, parsed.data.error.message);
      throw new ApiError(response.status, 'unexpected', `Cadence returned an unexpected error (${response.status}).`);
    }
    return response;
  }

  async function request<T>(method: string, path: string, schema: z.ZodType<T> | null, body?: unknown): Promise<T> {
    const response = await open(method, path, body);
    return schema ? schema.parse(await response.json()) : (undefined as T);
  }

  /** Resolves once the answer is complete and saved. */
  async function ask(input: AskAssistantInput, onEvent: (event: AnswerEvent) => void, signal?: AbortSignal) {
    const response = await open('POST', '/assistant/messages', input, signal);
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let rest = '';
    while (true) {
      const { done, value } = await reader.read().catch(() => {
        throw offline();
      });
      // Without an end, the connection was cut.
      if (done) throw offline();
      const lines = (rest + decoder.decode(value, { stream: true })).split('\n');
      rest = lines.pop()!;
      for (const line of lines) {
        const event = answerEventSchema.parse(JSON.parse(line));
        if (event.type === 'error') throw new ApiError(response.status, event.code, event.message);
        onEvent(event);
        if (event.type === 'end') return;
      }
    }
  }

  const task = (key: string) => `/tasks/${encodeURIComponent(key)}`;
  const project = (id: string) => `/projects/${encodeURIComponent(id)}`;
  const document = (projectId: string, id: string) => `${project(projectId)}/documents/${encodeURIComponent(id)}`;
  const folder = (projectId: string, id: string) => `${project(projectId)}/folders/${encodeURIComponent(id)}`;
  const rule = (projectId: string, id: string) => `${project(projectId)}/rules/${encodeURIComponent(id)}`;
  const conversation = (id: string) => `/assistant/conversations/${encodeURIComponent(id)}`;
  const board = (id: string) => `/boards/${encodeURIComponent(id)}`;
  const boardLink = (secret: string) => `/board-links/${encodeURIComponent(secret)}`;
  const boardFile = (id: string, fileId: string) => `${board(id)}/files/${encodeURIComponent(fileId)}`;
  const search = (values: Record<string, string | undefined>) => {
    const query = new URLSearchParams(
      Object.entries(values).filter((entry): entry is [string, string] => Boolean(entry[1])),
    );
    return query.size ? `?${query}` : '';
  };
  const comment = (id: string) => `/comments/${encodeURIComponent(id)}`;
  const note = (id: string) => `/notes/${encodeURIComponent(id)}`;

  return {
    me: () => request('GET', '/auth/me', meSchema),
    signUp: (input: SignUpInput) => request('POST', '/auth/sign-up', meSchema, input),
    login: (input: LoginInput) => request('POST', '/auth/login', meSchema, input),
    logout: () => request<void>('POST', '/auth/logout', null),

    loginForToken: (input: TokenLoginInput) => request('POST', '/auth/token', newTokenSchema, input),
    tokens: () => request('GET', '/tokens', z.array(tokenSchema)),
    createCheckToken: (input: CreateTokenInput) => request('POST', '/tokens', newTokenSchema, input),
    revokeToken: (id: string) => request<void>('DELETE', `/tokens/${encodeURIComponent(id)}`, null),
    check: (input: CheckInput) => request('POST', '/checks', checkResultSchema, input),

    dashboard: () => request('GET', '/dashboard', dashboardSchema),
    projects: () => request('GET', '/projects', z.array(projectSchema)),
    createProject: (input: CreateProjectInput) => request('POST', '/projects', projectSchema, input),
    updateProject: (id: string, input: UpdateProjectInput) => request<void>('PATCH', project(id), null, input),
    deleteProject: (id: string, input: ConfirmProjectInput) => request<void>('DELETE', project(id), null, input),
    removeAllTasks: (id: string, input: ConfirmProjectInput) =>
      request('DELETE', `${project(id)}/tasks`, z.object({ removed: z.number() }), input),
    addTag: (projectId: string, input: AddTagInput) =>
      request<void>('POST', `${project(projectId)}/tags`, null, input),
    /** A new name also reaches the tasks and views that use the tag. */
    updateTag: (projectId: string, input: UpdateTagInput) =>
      request<void>('PATCH', `${project(projectId)}/tags`, null, input),
    /** Also takes it off the tasks and views that use it. */
    removeTag: (projectId: string, input: RemoveTagInput) =>
      request<void>('DELETE', `${project(projectId)}/tags`, null, input),
    views: (projectId: string) => request('GET', `${project(projectId)}/views`, z.array(savedViewSchema)),
    createView: (projectId: string, input: CreateViewInput) =>
      request('POST', `${project(projectId)}/views`, savedViewSchema, input),
    updateView: (projectId: string, id: string, input: UpdateViewInput) =>
      request('PATCH', `${project(projectId)}/views/${encodeURIComponent(id)}`, savedViewSchema, input),
    deleteView: (projectId: string, id: string) =>
      request<void>('DELETE', `${project(projectId)}/views/${encodeURIComponent(id)}`, null),
    projectActivity: (id: string, query: ActivityQuery = {}) =>
      request('GET', `${project(id)}/activity${search(query)}`, activityPageSchema),

    integrations: (projectId: string) => request('GET', `${project(projectId)}/integrations`, integrationsSchema),
    updateBot: (projectId: string, input: BotSettings) =>
      request('PUT', `${project(projectId)}/bot`, integrationsSchema, input),
    addChannel: (projectId: string, input: AddChannelInput) =>
      request('POST', `${project(projectId)}/channels`, integrationsSchema, input),
    removeChannel: (projectId: string, id: string) =>
      request('DELETE', `${project(projectId)}/channels/${encodeURIComponent(id)}`, integrationsSchema),
    unlinkSlackApp: (projectId: string) =>
      request('DELETE', `${project(projectId)}/slack-app`, integrationsSchema),
    /** Returns the Google page where the calendar is approved. */
    connectCalendar: (projectId: string) =>
      request('POST', `${project(projectId)}/calendar`, z.object({ url: z.string() })),
    disconnectCalendar: (projectId: string) =>
      request('DELETE', `${project(projectId)}/calendar`, integrationsSchema),
    addTracker: (projectId: string, input: AddTrackerInput) =>
      request('POST', `${project(projectId)}/trackers`, integrationsSchema, input),
    removeTracker: (projectId: string, id: string) =>
      request('DELETE', `${project(projectId)}/trackers/${encodeURIComponent(id)}`, integrationsSchema),
    importIssues: (projectId: string, trackerId: string, input: ImportIssuesInput) =>
      request('POST', `${project(projectId)}/trackers/${encodeURIComponent(trackerId)}/import`, importResultSchema, input),

    assistant: () => request('GET', '/assistant', assistantSchema),
    conversation: (id: string) => request('GET', conversation(id), conversationSchema),
    deleteConversation: (id: string) => request<void>('DELETE', conversation(id), null),
    askAssistant: ask,
    /** Closing the connection should be enough, but a proxy in between may not pass that on. */
    stopAnswer: (conversationId: string) => request<void>('POST', `${conversation(conversationId)}/stop`, null),
    projectPrompts: (projectId: string) => request('GET', `${project(projectId)}/prompts`, projectPromptsSchema),
    updateProjectPrompts: (projectId: string, input: ProjectPrompts) =>
      request('PUT', `${project(projectId)}/prompts`, projectPromptsSchema, input),

    boards: () => request('GET', '/boards', z.array(boardSchema)),
    projectBoards: (projectId: string) => request('GET', `${project(projectId)}/boards`, projectBoardsSchema),
    createBoard: (projectId: string, input: CreateBoardInput) =>
      request('POST', `${project(projectId)}/boards`, boardSchema, input),
    board: (id: string) => request('GET', board(id), boardSchema),
    updateBoard: (id: string, input: UpdateBoardInput) => request('PATCH', board(id), boardSchema, input),
    deleteBoard: (id: string) => request<void>('DELETE', board(id), null),
    boardSharing: (id: string) => request('GET', `${board(id)}/sharing`, boardSharingSchema),
    inviteToBoard: (id: string, input: InviteToBoardInput) =>
      request<void>('POST', `${board(id)}/invites`, null, input),
    updateBoardLink: (id: string, input: UpdateLinkInput) =>
      request('PUT', `${board(id)}/link`, boardSharingSchema, input),
    resetBoardLink: (id: string) => request('POST', `${board(id)}/link/reset`, boardSharingSchema),
    removeBoardGuest: (id: string, userId: string) =>
      request<void>('DELETE', `${board(id)}/guests/${encodeURIComponent(userId)}`, null),
    boardLink: (secret: string) => request('GET', boardLink(secret), boardLinkPreviewSchema),
    openBoardLink: (secret: string) =>
      request('POST', `${boardLink(secret)}/open`, z.object({ boardId: z.uuid() })),
    boardFile: (id: string, fileId: string) => request('GET', boardFile(id, fileId), boardFileSchema),
    saveBoardFile: (id: string, fileId: string, file: BoardFile) =>
      request<void>('PUT', boardFile(id, fileId), null, file),

    documents: (projectId: string) => request('GET', `${project(projectId)}/documents`, documentTreeSchema),
    document: (projectId: string, id: string) => request('GET', document(projectId, id), documentDetailSchema),
    createDocument: (projectId: string, input: CreateDocumentInput) =>
      request('POST', `${project(projectId)}/documents`, documentDetailSchema, input),
    updateDocument: (projectId: string, id: string, input: UpdateDocumentInput) =>
      request('PATCH', document(projectId, id), documentDetailSchema, input),
    saveDocument: (projectId: string, id: string, input: SaveDocumentInput) =>
      request('PUT', `${document(projectId, id)}/content`, documentDetailSchema, input),
    deleteDocument: (projectId: string, id: string) => request<void>('DELETE', document(projectId, id), null),
    documentVersions: (projectId: string, id: string) =>
      request('GET', `${document(projectId, id)}/versions`, z.array(documentVersionSchema)),
    documentVersion: (projectId: string, id: string, version: number) =>
      request('GET', `${document(projectId, id)}/versions/${version}`, documentVersionDetailSchema),
    createFolder: (projectId: string, input: CreateFolderInput) =>
      request('POST', `${project(projectId)}/folders`, folderSchema, input),
    renameFolder: (projectId: string, id: string, input: RenameFolderInput) =>
      request('PATCH', folder(projectId, id), folderSchema, input),
    deleteFolder: (projectId: string, id: string) => request<void>('DELETE', folder(projectId, id), null),

    rules: (projectId: string) => request('GET', `${project(projectId)}/rules`, ruleSetSchema),
    rule: (projectId: string, id: string) => request('GET', rule(projectId, id), ruleDetailSchema),
    createRule: (projectId: string, input: CreateRuleInput) =>
      request('POST', `${project(projectId)}/rules`, ruleDetailSchema, input),
    saveRule: (projectId: string, id: string, input: SaveRuleInput) =>
      request('PUT', `${rule(projectId, id)}/content`, ruleDetailSchema, input),
    deleteRule: (projectId: string, id: string) => request<void>('DELETE', rule(projectId, id), null),
    applyRuleTemplate: (projectId: string, input: ApplyRuleTemplateInput) =>
      request('POST', `${project(projectId)}/rules/from-template`, applyRuleTemplateResultSchema, input),
    ruleTemplates: () => request('GET', '/rule-templates', z.array(ruleTemplateSchema)),
    createRuleTemplate: (input: CreateRuleTemplateInput) =>
      request('POST', '/rule-templates', ruleTemplateSchema, input),
    deleteRuleTemplate: (id: string) =>
      request<void>('DELETE', `/rule-templates/${encodeURIComponent(id)}`, null),

    members: (projectId: string) => request('GET', `${project(projectId)}/members`, z.array(memberSchema)),
    addPerson: (projectId: string, input: AddPersonInput) =>
      request('POST', `${project(projectId)}/members`, addPersonResultSchema, input),
    updateMember: (projectId: string, userId: string, input: UpdateMemberInput) =>
      request<void>('PATCH', `${project(projectId)}/members/${encodeURIComponent(userId)}`, null, input),
    removeMember: (projectId: string, userId: string) =>
      request<void>('DELETE', `${project(projectId)}/members/${encodeURIComponent(userId)}`, null),
    invites: (projectId: string) => request('GET', `${project(projectId)}/invites`, z.array(inviteSchema)),
    revokeInvite: (projectId: string, id: string) =>
      request<void>('DELETE', `${project(projectId)}/invites/${encodeURIComponent(id)}`, null),
    invite: (secret: string) => request('GET', `/invites/${encodeURIComponent(secret)}`, invitePreviewSchema),
    acceptInvite: (secret: string) =>
      request('POST', `/invites/${encodeURIComponent(secret)}/accept`, z.object({ projectId: z.uuid() })),

    tasks: (filter: TaskFilter = {}) => request('GET', `/tasks${search(filter)}`, z.array(taskSummarySchema)),
    task: (key: string) => request('GET', task(key), taskDetailSchema),
    createTask: (input: CreateTaskInput) => request('POST', '/tasks', taskDetailSchema, input),
    updateTask: (key: string, input: UpdateTaskInput) => request('PATCH', task(key), taskDetailSchema, input),
    moveTask: (key: string, input: MoveTaskInput) => request('POST', `${task(key)}/move`, taskDetailSchema, input),
    addComment: (key: string, input: MessageInput) =>
      request('POST', `${task(key)}/comments`, taskDetailSchema, input),
    replyToComment: (id: string, input: MessageInput) =>
      request('POST', `${comment(id)}/replies`, taskDetailSchema, input),
    resolveChangeRequest: (id: string) => request('POST', `${comment(id)}/resolve`, taskDetailSchema),

    saveSolution: (key: string, input: SaveSolutionInput) =>
      request('PUT', `${task(key)}/solution`, taskDetailSchema, input),
    submit: (key: string, input: AtVersionInput) => request('POST', `${task(key)}/submit`, taskDetailSchema, input),
    withdraw: (key: string) => request('POST', `${task(key)}/withdraw`, taskDetailSchema),
    approve: (key: string, input: AtVersionInput) => request('POST', `${task(key)}/approve`, taskDetailSchema, input),
    requestChanges: (key: string, input: RequestChangesInput) =>
      request('POST', `${task(key)}/request-changes`, taskDetailSchema, input),
    revoke: (key: string) => request('POST', `${task(key)}/revoke`, taskDetailSchema),
    start: (key: string) => request('POST', `${task(key)}/start`, taskDetailSchema),
    finish: (key: string) => request('POST', `${task(key)}/finish`, taskDetailSchema),

    planEval: (key: string) => request('GET', `${task(key)}/plan-eval`, agentStateSchema),
    /** Starts it and returns at once. Ask for `planEval` to follow it. */
    startPlanEval: (key: string, input: AtVersionInput) =>
      request('POST', `${task(key)}/plan-eval`, agentStateSchema, input),

    addNote: (key: string, input: CreateNoteInput) => request('POST', `${task(key)}/notes`, taskDetailSchema, input),
    replyToNote: (id: string, input: MessageInput) => request('POST', `${note(id)}/replies`, taskDetailSchema, input),
    resolveNote: (id: string) => request('POST', `${note(id)}/resolve`, taskDetailSchema),
    applyNote: (id: string, input: AtVersionInput) => request('POST', `${note(id)}/apply`, taskDetailSchema, input),
  };
}
export type Client = ReturnType<typeof createClient>;
