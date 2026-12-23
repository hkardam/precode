import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';

export interface Credentials {
  server: string;
  token: string;
}

type Env = Record<string, string | undefined>;

function folder(env: Env): string {
  const base =
    env.XDG_CONFIG_HOME || (process.platform === 'win32' && env.APPDATA) || join(env.HOME || homedir(), '.config');
  return join(base, 'cadence');
}

export const credentialsPath = (env: Env) => join(folder(env), 'credentials.json');

export async function readCredentials(env: Env): Promise<Credentials | null> {
  let text: string;
  try {
    text = await readFile(credentialsPath(env), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
  try {
    const { server, token } = JSON.parse(text) as Partial<Credentials>;
    return typeof server === 'string' && typeof token === 'string' ? { server, token } : null;
  } catch {
    return null; // Damaged file: signing in again replaces it.
  }
}

/** Only the owner can read the file. Written beside the old one, so a crash never leaves half a file. */
export async function saveCredentials(env: Env, { server, token }: Credentials): Promise<void> {
  await mkdir(folder(env), { recursive: true, mode: 0o700 });
  const path = credentialsPath(env);
  const temporary = `${path}.${process.pid}`;
  await writeFile(temporary, `${JSON.stringify({ server, token }, null, 2)}\n`, { mode: 0o600 });
  await rename(temporary, path);
}

export async function deleteCredentials(env: Env): Promise<void> {
  await rm(credentialsPath(env), { force: true });
}
