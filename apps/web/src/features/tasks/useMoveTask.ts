import type { BoardColumn, TaskSummary } from '@cadence/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, messageOf, storeTask } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';

/** Shows the task in its new column at once, and puts it back if the server says no. */
export function useMoveTask() {
  const client = useQueryClient();
  const replace = (key: string, change: (task: TaskSummary) => TaskSummary) =>
    client.setQueriesData<TaskSummary[]>({ queryKey: ['tasks'] }, (all) =>
      all?.map((task) => (task.key === key ? change(task) : task)),
    );
  return useMutation({
    mutationFn: ({ task, to }: { task: TaskSummary; to: BoardColumn }) => api.moveTask(task.key, { to }),
    onMutate: async ({ task, to }) => {
      await client.cancelQueries({ queryKey: ['tasks'] });
      replace(task.key, (current) => ({ ...current, status: to }));
    },
    onSuccess: (moved) => {
      replace(moved.key, () => moved);
      storeTask(client, moved);
    },
    onError: (error, { task }) => {
      showToast(messageOf(error), 'error');
      replace(task.key, () => task);
      // What is on screen may be out of date.
      for (const queryKey of [['tasks'], ['task']]) void client.invalidateQueries({ queryKey });
    },
  });
}
