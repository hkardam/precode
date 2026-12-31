import { QueryClient } from '@tanstack/react-query';
import type { Bridge, Events, Requests } from '../../shared/api.ts';

const bridge = (window as unknown as { cadence: Bridge }).cadence;

export const isMac = bridge.platform === 'darwin';

/** Asks the main process, and throws its explanation when that fails. */
export async function call<Name extends keyof Requests>(
  name: Name,
  ...args: Parameters<Requests[Name]>
): Promise<Awaited<ReturnType<Requests[Name]>>> {
  const result = await bridge.call(name, args);
  if ('error' in result) throw new Error(result.error);
  return result.value as Awaited<ReturnType<Requests[Name]>>;
}

type Listeners = { [Name in keyof Events]: (...args: Events[Name]) => void };

export function listen(listeners: Listeners) {
  bridge.on((name, args) => (listeners[name as keyof Events] as (...args: unknown[]) => void)(...args));
}

/** Files and git also change outside the app, so what is on screen is read again while the window is visible. */
export const refreshEvery = 2000;

export const queryClient = new QueryClient({
  defaultOptions: {
    // Nothing here needs the internet, which these would otherwise wait for.
    queries: { networkMode: 'always', retry: false, refetchOnWindowFocus: 'always' },
    mutations: { networkMode: 'always' },
  },
});

export const refresh = () => queryClient.invalidateQueries();

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
