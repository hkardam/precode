/** How the server calls other services. Tests pass a stand-in. */
export type Send = (url: string, init?: RequestInit) => Promise<Response>;

/** Never follows redirects, so an allowed address can't lead somewhere else. */
export const sendOut: Send = (url, init) =>
  fetch(url, { ...init, redirect: 'manual', signal: AbortSignal.timeout(15_000) });

/** For answers that take long to arrive. The caller has to give a signal that ends the call. */
export const sendUntilStopped: Send = (url, init) => fetch(url, { ...init, redirect: 'manual' });
