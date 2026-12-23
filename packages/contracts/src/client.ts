import { z } from 'zod';
import {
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
  AddPersonInput,
  AtVersionInput,
  CheckInput,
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
  UpdateTaskInput,
} from './requests.ts';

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
  async function request<T>(method: string, path: string, schema: z.ZodType<T> | null, body?: unknown): Promise<T> {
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
      });
    } catch {
      throw new ApiError(0, 'offline', 'Could not reach Cadence. Check your connection and try again.');
    }
    if (!response.ok) {
      const parsed = errorSchema.safeParse(await response.json().catch(() => null));
      if (parsed.success) throw new ApiError(response.status, parsed.data.error.code, parsed.data.error.message);
      throw new ApiError(response.status, 'unexpected', `Cadence returned an unexpected error (${response.status}).`);
    }
    return schema ? schema.parse(await response.json()) : (undefined as T);
  }

  const task = (key: string) => `/tasks/${encodeURIComponent(key)}`;
  const project = (id: string) => `/projects/${encodeURIComponent(id)}`;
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

    tasks: (filter: TaskFilter = {}) => {
      const query = new URLSearchParams(
        Object.entries(filter).filter((entry): entry is [string, string] => Boolean(entry[1])),
      );
      return request('GET', `/tasks${query.size ? `?${query}` : ''}`, z.array(taskSummarySchema));
    },
    task: (key: string) => request('GET', task(key), taskDetailSchema),
    createTask: (input: CreateTaskInput) => request('POST', '/tasks', taskDetailSchema, input),
    updateTask: (key: string, input: UpdateTaskInput) => request('PATCH', task(key), taskDetailSchema, input),
    addComment: (key: string, input: MessageInput) =>
      request('POST', `${task(key)}/comments`, taskDetailSchema, input),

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

    addNote: (key: string, input: CreateNoteInput) => request('POST', `${task(key)}/notes`, taskDetailSchema, input),
    replyToNote: (id: string, input: MessageInput) => request('POST', `${note(id)}/replies`, taskDetailSchema, input),
    resolveNote: (id: string) => request('POST', `${note(id)}/resolve`, taskDetailSchema),
    applyNote: (id: string, input: AtVersionInput) => request('POST', `${note(id)}/apply`, taskDetailSchema, input),
  };
}
export type Client = ReturnType<typeof createClient>;
