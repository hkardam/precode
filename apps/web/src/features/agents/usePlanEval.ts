import type { TaskDetail } from '@cadence/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, messageOf, queries } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';

/** The plan eval of a task. It runs on the server, so everyone who has the task open can follow it. */
export function usePlanEval(task: TaskDetail) {
  const client = useQueryClient();
  const query = queries.planEval(task.key);
  const state = useQuery(query);
  const start = useMutation({
    mutationFn: () => api.startPlanEval(task.key, { version: task.version }),
    onSuccess: (started) => client.setQueryData(query.queryKey, started),
    onError: (error) => {
      showToast(messageOf(error), 'error');
      // Someone else may have started it, or the task has moved on.
      void client.invalidateQueries({ queryKey: query.queryKey });
      void client.invalidateQueries({ queryKey: queries.task(task.key).queryKey });
    },
  });
  return { state, start };
}
