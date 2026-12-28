import type { Integrations } from '@cadence/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { messageOf, queries } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';

/** Runs any API call that returns the project's integrations. What should follow goes inside the change. */
export function useIntegrationChange(projectId: string, { toastErrors = true } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (change: () => Promise<Integrations>) => {
      client.setQueryData(queries.integrations(projectId).queryKey, await change());
    },
    onError: (error) => {
      if (toastErrors) showToast(messageOf(error), 'error');
    },
  });
}
