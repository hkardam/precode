import { createClient, type Client } from '@cadence/contracts';
import { readCredentials } from '@cadence/workspace';
import { CliError, type Io } from './io.ts';

const local = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Turns what someone typed into an address, and refuses to send passwords or tokens unencrypted. */
export function serverAddress(value: string): string {
  const text = value.trim();
  const address = /^https?:\/\//i.test(text) ? text : `https://${text}`;
  if (!URL.canParse(address)) throw new CliError(`“${text}” is not a server address.`);
  const url = new URL(address);
  if (url.protocol === 'http:' && !local.has(url.hostname)) {
    throw new CliError(`Use https for ${url.host}. Plain http would expose your token to the network.`);
  }
  return url.origin;
}

/** Uses CADENCE_URL and CADENCE_TOKEN when set, and otherwise the saved sign-in. */
export async function connect(io: Io): Promise<{ api: Client; server: string }> {
  const { CADENCE_URL: url, CADENCE_TOKEN: token, CI: isCi } = io.env;
  if (url || token || isCi) {
    const missing = [!url && 'CADENCE_URL', !token && 'CADENCE_TOKEN'].filter(Boolean).join(' and ');
    if (missing) {
      throw new CliError(
        isCi
          ? `Not set: ${missing}. In GitLab, go to Settings > CI/CD > Variables, and leave “Protect variable” off so merge requests can use them.`
          : `Not set: ${missing}. Set both variables, or neither to use your saved sign-in.`,
      );
    }
    return open(io, serverAddress(url!), token!);
  }
  const saved = await readCredentials(io.env);
  if (!saved) throw new CliError('You are not signed in. Run: cadence login');
  return open(io, serverAddress(saved.server), saved.token);
}

const open = (io: Io, server: string, token: string) => ({
  server,
  api: createClient({ baseUrl: server, token, fetch: io.fetch }),
});
