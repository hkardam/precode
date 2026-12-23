import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api, messageOf, queries } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';

export function useSignOut() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: api.logout,
    onSuccess: () => {
      client.setQueryData(queries.me().queryKey, null);
      // Forget everything this person could see, so the next one never gets a glimpse of it.
      client.removeQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    },
    onError: (error) => showToast(messageOf(error), 'error'),
  });
}
