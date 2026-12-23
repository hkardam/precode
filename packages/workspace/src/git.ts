import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export class GitError extends Error {
  override readonly name = 'GitError';
}

export interface ChangedFile {
  path: string;
  /** Null for binary files. */
  added: number | null;
  deleted: number | null;
}

async function git(cwd: string, ...args: string[]): Promise<string> {
  try {
    const { stdout } = await run('git', args, { cwd, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (error) {
    const { code, stderr } = error as NodeJS.ErrnoException & { stderr?: string };
    if (code === 'ENOENT') throw new GitError('Git is not installed, or this folder no longer exists.');
    throw new GitError(stderr?.trim() || `git ${args[0]} failed.`);
  }
}

const attempt = (cwd: string, ...args: string[]): Promise<string | null> =>
  git(cwd, ...args).then(
    (output) => output.trim() || null,
    () => null,
  );

/** Throws git's own explanation when the folder is not a repository it can use. */
export async function assertRepository(cwd: string): Promise<void> {
  await git(cwd, 'rev-parse', '--git-dir');
}

/** Null when no branch is checked out, as in CI. */
export const currentBranch = (cwd: string) => attempt(cwd, 'symbolic-ref', '--quiet', '--short', 'HEAD');

export async function repoName(cwd: string): Promise<string | null> {
  const url = await attempt(cwd, 'remote', 'get-url', 'origin');
  return url?.replace(/\/+$/, '').replace(/\.git$/, '').split(/[/:]/).pop() || null;
}

export const findCommit = (cwd: string, ref: string) =>
  attempt(cwd, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${ref}^{commit}`);

/** The branch that changes are compared with when nobody names one. */
export async function defaultBase(cwd: string): Promise<string | null> {
  const remoteHead = await attempt(cwd, 'symbolic-ref', '--quiet', '--short', 'refs/remotes/origin/HEAD');
  for (const ref of [remoteHead, 'origin/main', 'origin/master', 'main', 'master']) {
    if (ref && (await findCommit(cwd, ref))) return ref;
  }
  return null;
}

/** Files committed on `head` since it split from `base`. Later work on `base` is left out. */
export async function changedFiles(cwd: string, base: string, head: string): Promise<ChangedFile[]> {
  const [from, to] = [await findCommit(cwd, base), await findCommit(cwd, head)];
  const missing = from ? (to ? null : head) : base;
  if (missing) throw new GitError(`Commit ${missing} is not in this copy of the repository.`);
  const output = await git(cwd, 'diff', '--numstat', '-z', '--find-renames', '--no-ext-diff', `${from}...${to}`);
  return parseNumstat(output);
}

/** Entries are "added⇥deleted⇥path", or for renames "added⇥deleted⇥" then the old and new paths. */
function parseNumstat(output: string): ChangedFile[] {
  const fields = output.split('\0');
  const files: ChangedFile[] = [];
  const count = (value = '-') => (value === '-' ? null : Number(value));
  for (let i = 0; i < fields.length - 1; i++) {
    const [added, deleted, ...rest] = fields[i]!.split('\t');
    const path = rest.join('\t') || fields[(i += 2)]!;
    files.push({ path, added: count(added), deleted: count(deleted) });
  }
  return files;
}
