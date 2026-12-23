import { useMutation, useQueryClient } from '@tanstack/react-query';
import { messageOf } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';

/**
 * Runs a change to who is in a project or what they may do. Put what should follow inside the change itself:
 * the row or dialog that started it may be gone by the time the page has caught up.
 */
export function usePeopleChange({ toastErrors = true } = {}) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (change: () => Promise<void>) => change(),
    // Roles decide what every task allows, so nothing on screen can be trusted after a change, or a refused one.
    onSettled: () => client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'me' }),
    onError: (error) => {
      if (toastErrors) showToast(messageOf(error), 'error');
    },
  });
}
