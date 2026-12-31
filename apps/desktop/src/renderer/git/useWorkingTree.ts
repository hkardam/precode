import { useQuery } from '@tanstack/react-query';
import { call, refreshEvery } from '../lib/desktop.ts';

/** Null when the folder is not in a git repository. */
export const useWorkingTree = () =>
  useQuery({ queryKey: ['git', 'status'], queryFn: () => call('git:status'), refetchInterval: refreshEvery });
