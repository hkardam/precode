import { createClient, roleLabels } from '@cadence/contracts';
import { deleteCredentials, readCredentials, saveCredentials } from '@cadence/workspace';
import { hostname } from 'node:os';
import { serverAddress } from '../connect.ts';
import { clean, CliError, type Io } from '../io.ts';

export async function login(io: Io, { server: given }: { server?: string }): Promise<number> {
  if (!io.interactive) {
    throw new CliError('Signing in needs a terminal. In CI, set CADENCE_URL and CADENCE_TOKEN instead.');
  }
  const previous = await readCredentials(io.env);
  const suggestion = previous ? ` (${previous.server})` : '';
  const server = serverAddress(given ?? ((await io.ask(`Server address${suggestion}: `)) || previous?.server || ''));
  const email = await io.ask('Email: ');
  const password = await io.ask('Password: ', { hidden: true });

  const api = createClient({ baseUrl: server, fetch: io.fetch });
  const { secret, owner } = await api.loginForToken({ email, password, tokenName: hostname().slice(0, 80) || 'CLI' });
  await saveCredentials(io.env, { server, token: secret });
  if (previous) await revoke(io, previous);

  const { role } = await createClient({ baseUrl: server, token: secret, fetch: io.fetch }).me();
  io.print(`Signed in to ${server} as ${clean(owner.name)} (${roleLabels[role]}).`);
  return 0;
}

export async function logout(io: Io): Promise<number> {
  const saved = await readCredentials(io.env);
  if (!saved) {
    io.print('You are not signed in.');
    return 0;
  }
  const revoked = await revoke(io, saved);
  await deleteCredentials(io.env);
  io.print(`Signed out of ${saved.server}.`);
  if (!revoked) io.printError('The server could not be reached, so this token stays valid until it expires.');
  return 0;
}

const revoke = (io: Io, { server, token }: { server: string; token: string }) =>
  createClient({ baseUrl: server, token, fetch: io.fetch })
    .logout()
    .then(
      () => true,
      () => false,
    );
