import type { Me } from '@cadence/contracts';
import { useQuery } from '@tanstack/react-query';
import { queries } from '../../lib/api.ts';

/** The signed-in user. Only for pages inside the app shell, which sends everyone else to sign in. */
export function useMe(): Me {
  const { data } = useQuery(queries.me());
  if (!data) throw new Error('useMe was used outside the signed-in app');
  return data;
}
