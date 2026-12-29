import type { Project, UpdateProjectInput } from '@cadence/contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api.ts';

export function useProjectUpdate(project: Project) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateProjectInput) => {
      await api.updateProject(project.id, input);
      // Tasks show the project's name too.
      await client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    },
  });
}
