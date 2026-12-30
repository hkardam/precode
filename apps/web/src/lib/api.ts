import { ApiError, createClient, type TaskDetail, type TaskFilter } from '@cadence/contracts';
import {
  infiniteQueryOptions,
  keepPreviousData,
  MutationCache,
  queryOptions,
  QueryCache,
  QueryClient,
  useMutation,
  useQueryClient,
} from '@tanstack/react-query';
import { showToast } from './toast.ts';

export const api = createClient();

export const messageOf = (error: unknown) =>
  error instanceof ApiError ? error.message : 'Something went wrong. Try again in a moment.';

function signOutIfExpired(error: unknown) {
  if (error instanceof ApiError && error.code === 'unauthenticated') queryClient.setQueryData(queries.me().queryKey, null);
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: signOutIfExpired }),
  mutationCache: new MutationCache({ onError: signOutIfExpired }),
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      // Retrying only helps when the network or server failed, not when the answer was "no".
      retry: (failures, error) =>
        failures < 2 && error instanceof ApiError && (error.status === 0 || error.status >= 500),
    },
  },
});

export const queries = {
  me: () =>
    queryOptions({
      queryKey: ['me'],
      staleTime: 5 * 60_000,
      queryFn: () =>
        api.me().catch((error: unknown) => {
          if (error instanceof ApiError && error.status === 401) return null;
          throw error;
        }),
    }),
  dashboard: () => queryOptions({ queryKey: ['dashboard'], queryFn: api.dashboard }),
  projects: () => queryOptions({ queryKey: ['projects'], queryFn: api.projects }),
  members: (projectId: string) =>
    queryOptions({ queryKey: ['members', projectId], queryFn: () => api.members(projectId) }),
  invites: (projectId: string) =>
    queryOptions({ queryKey: ['invites', projectId], queryFn: () => api.invites(projectId) }),
  integrations: (projectId: string) =>
    queryOptions({ queryKey: ['integrations', projectId], queryFn: () => api.integrations(projectId) }),
  projectActivity: (projectId: string, actorId?: string) =>
    infiniteQueryOptions({
      queryKey: ['activity', projectId, actorId],
      queryFn: ({ pageParam }) => api.projectActivity(projectId, { before: pageParam, actorId }),
      initialPageParam: undefined as string | undefined,
      getNextPageParam: (page) => (page.hasMore ? page.entries.at(-1)?.id : undefined),
    }),
  assistant: () => queryOptions({ queryKey: ['assistant'], queryFn: api.assistant }),
  conversation: (id: string) =>
    queryOptions({ queryKey: ['conversation', id], queryFn: () => api.conversation(id) }),
  projectPrompts: (projectId: string) =>
    queryOptions({ queryKey: ['prompts', projectId], queryFn: () => api.projectPrompts(projectId) }),
  boards: () => queryOptions({ queryKey: ['boards'], queryFn: api.boards }),
  projectBoards: (projectId: string) =>
    queryOptions({ queryKey: ['boards', projectId], queryFn: () => api.projectBoards(projectId) }),
  boardSharing: (id: string) =>
    queryOptions({ queryKey: ['board-sharing', id], staleTime: 0, queryFn: () => api.boardSharing(id) }),
  boardLink: (secret: string) =>
    queryOptions({ queryKey: ['board-link', secret], queryFn: () => api.boardLink(secret) }),
  board: (id: string) => queryOptions({ queryKey: ['board', id], queryFn: () => api.board(id) }),
  documents: (projectId: string) =>
    queryOptions({ queryKey: ['documents', projectId], queryFn: () => api.documents(projectId) }),
  document: (projectId: string, id: string) =>
    queryOptions({ queryKey: ['document', projectId, id], queryFn: () => api.document(projectId, id) }),
  documentVersions: (projectId: string, id: string) =>
    queryOptions({
      queryKey: ['document-versions', projectId, id],
      queryFn: () => api.documentVersions(projectId, id),
    }),
  documentVersion: (projectId: string, id: string, version: number) =>
    queryOptions({
      queryKey: ['document-version', projectId, id, version],
      queryFn: () => api.documentVersion(projectId, id, version),
      // What was saved once never changes.
      staleTime: Infinity,
    }),
  rules: (projectId: string) => queryOptions({ queryKey: ['rules', projectId], queryFn: () => api.rules(projectId) }),
  rule: (projectId: string, id: string) =>
    queryOptions({ queryKey: ['rule', projectId, id], queryFn: () => api.rule(projectId, id) }),
  ruleTemplates: () => queryOptions({ queryKey: ['rule-templates'], queryFn: api.ruleTemplates }),
  views: (projectId: string) => queryOptions({ queryKey: ['views', projectId], queryFn: () => api.views(projectId) }),
  invite: (secret: string) => queryOptions({ queryKey: ['invite', secret], queryFn: () => api.invite(secret) }),
  tasks: (filter: TaskFilter) =>
    queryOptions({ queryKey: ['tasks', filter], queryFn: () => api.tasks(filter), placeholderData: keepPreviousData }),
  task: (key: string) => queryOptions({ queryKey: ['task', key.toUpperCase()], queryFn: () => api.task(key) }),
  planEval: (key: string) =>
    queryOptions({
      queryKey: ['plan-eval', key.toUpperCase()],
      queryFn: () => api.planEval(key),
      refetchInterval: ({ state }) => (state.data?.running ? 2000 : false),
    }),
};

/** Shows a changed task at once and marks every list that might include it as out of date. */
export function storeTask(client: QueryClient, task: TaskDetail) {
  client.setQueryData(queries.task(task.key).queryKey, task);
  for (const queryKey of [['dashboard'], ['tasks'], ['projects'], ['members'], ['activity']]) {
    void client.invalidateQueries({ queryKey });
  }
}

/** Runs any API call that returns the updated task: approving, commenting, editing and so on. */
export function useTaskChange(key: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: () => Promise<TaskDetail>) => change(),
    onSuccess: (task) => storeTask(client, task),
    onError: (error) => {
      showToast(messageOf(error), 'error');
      // A conflict means what is on screen is out of date.
      if (error instanceof ApiError && error.status === 409) {
        void client.invalidateQueries({ queryKey: queries.task(key).queryKey });
      }
    },
  });
}
