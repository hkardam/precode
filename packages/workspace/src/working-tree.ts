import { lstat, readFile, readlink } from 'node:fs/promises';
import { join } from 'node:path';
import { currentBranch, findCommit } from './git.ts';
import { GitError, runGit, type GitOptions } from './run-git.ts';
import { decodeText } from './text.ts';

/** M changed, A added, D deleted, R renamed, C copied, T another kind of file, U in conflict, ? not in git yet. */
export type ChangeCode = 'M' | 'A' | 'D' | 'R' | 'C' | 'T' | 'U' | '?';

export interface FileChange {
  /** From the top of the repository, with forward slashes. A folder that is its own repository ends with one. */
  path: string;
  /** Where a renamed or copied file came from. */
  oldPath?: string;
  /** What the next commit will hold. */
  staged: ChangeCode | null;
  /** What is not staged yet. */
  unstaged: ChangeCode | null;
}

export interface WorkingTree {
  /** Where the asked folder is in the repository, such as "apps/web/". Empty for the top. */
  prefix: string;
  /** Null when no branch is checked out. */
  branch: string | null;
  /** Null when the branch was never pushed. */
  upstream: string | null;
  ahead: number;
  behind: number;
  files: FileChange[];
}

export interface Branch {
  name: string;
  /** Only on a remote so far. Switching to it makes a local copy. */
  isRemote: boolean;
}

// Paths are names, never patterns. The monitor is a program that a repository's own settings can name, so opening a
// folder must not start it.
const always = ['--literal-pathspecs', '-c', 'core.fsmonitor=false'];

const git = async (cwd: string, args: string[], options?: GitOptions): Promise<string> =>
  (await runGit(cwd, [...always, ...args], options)).toString();

/** Paths go through the standard input, because a long list doesn't fit on a command line. */
const withPaths = (cwd: string, args: string[], paths: string[]) =>
  git(cwd, [...args, '--pathspec-from-file=-', '--pathspec-file-nul'], { input: paths.join('\0') });

const withoutNewline = (output: string) => output.replace(/\r?\n$/, '');

/** The top folder of the repository that holds this folder, or null when there is none. */
export async function repositoryRoot(cwd: string): Promise<string | null> {
  try {
    return withoutNewline(await git(cwd, ['rev-parse', '--show-toplevel'], { env: { LC_ALL: 'C' } }));
  } catch (error) {
    if (error instanceof GitError && /not a git repository/i.test(error.message)) return null;
    throw error;
  }
}

export async function createRepository(cwd: string): Promise<void> {
  await git(cwd, ['init']);
}

export async function workingTree(cwd: string): Promise<WorkingTree> {
  // Without optional locks, looking never gets in the way of a git command in a terminal.
  const env = { GIT_OPTIONAL_LOCKS: '0' };
  const [prefix, output] = await Promise.all([
    git(cwd, ['rev-parse', '--show-prefix']),
    git(cwd, ['status', '--porcelain=v2', '--branch', '-z', '--untracked-files=all'], { env }),
  ]);
  return { prefix: withoutNewline(prefix), ...parseStatus(output) };
}

/** Reads git's "porcelain v2" format. */
export function parseStatus(output: string): Omit<WorkingTree, 'prefix'> {
  const tree: Omit<WorkingTree, 'prefix'> = { branch: null, upstream: null, ahead: 0, behind: 0, files: [] };
  const code = (letter: string) => (letter === '.' ? null : (letter as ChangeCode));
  /** The path follows a fixed number of fields, and can hold spaces itself. */
  const pathAfter = (line: string, fields: number) => line.split(' ').slice(fields).join(' ');

  const lines = output.split('\0');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const [staged, unstaged] = [code(line[2] ?? '.'), code(line[3] ?? '.')];
    if (line.startsWith('# branch.head ')) {
      const name = line.slice('# branch.head '.length);
      tree.branch = name === '(detached)' ? null : name;
    } else if (line.startsWith('# branch.upstream ')) {
      tree.upstream = line.slice('# branch.upstream '.length);
    } else if (line.startsWith('# branch.ab ')) {
      const [ahead, behind] = line.slice('# branch.ab '.length).split(' ').map(Number);
      tree.ahead = ahead!;
      tree.behind = Math.abs(behind!);
    } else if (line.startsWith('1 ')) {
      tree.files.push({ path: pathAfter(line, 8), staged, unstaged });
    } else if (line.startsWith('2 ')) {
      tree.files.push({ path: pathAfter(line, 9), oldPath: lines[++i]!, staged, unstaged });
    } else if (line.startsWith('u ')) {
      tree.files.push({ path: pathAfter(line, 10), staged: null, unstaged: 'U' });
    } else if (line.startsWith('? ')) {
      tree.files.push({ path: line.slice(2), staged: null, unstaged: '?' });
    }
  }
  return tree;
}

// These take the top folder of the repository, since that is where the paths start.

export async function stage(top: string, paths: string[]): Promise<void> {
  if (paths.length > 0) await withPaths(top, ['add', '--all'], paths);
}

export async function unstage(top: string, paths: string[]): Promise<void> {
  if (paths.length === 0) return;
  if (await findCommit(top, 'HEAD')) await withPaths(top, ['reset', '--quiet'], paths);
  // Before the first commit there is nothing to go back to.
  else await withPaths(top, ['rm', '--cached', '--force', '--quiet', '-r'], paths);
}

/** Puts files back as they are staged, or else committed. What was changed since then is lost. */
export async function discard(top: string, paths: string[]): Promise<void> {
  if (paths.length > 0) await withPaths(top, ['restore', '--worktree'], paths);
}

export async function commit(top: string, message: string): Promise<void> {
  await git(top, ['commit', '--quiet', '--file=-'], { input: message, isDetached: true });
}

export async function listBranches(top: string): Promise<Branch[]> {
  const list = async (folder: string) => {
    const format = '--format=%(refname)%00%(symref)';
    const lines = (await git(top, ['for-each-ref', '--sort=-committerdate', format, folder])).split('\n');
    return lines
      .map((line) => line.split('\0'))
      .filter(([ref, target]) => ref && !target)
      .map(([ref]) => ref!.slice(folder.length + 1));
  };
  const [local, remote] = await Promise.all([list('refs/heads'), list('refs/remotes')]);
  const known = new Set(local);
  const remoteOnly = new Set(remote.map((name) => name.slice(name.indexOf('/') + 1)).filter((name) => !known.has(name)));
  return [
    ...local.map((name) => ({ name, isRemote: false })),
    ...[...remoteOnly].map((name) => ({ name, isRemote: true })),
  ];
}

export async function switchBranch(top: string, name: string, { create = false } = {}): Promise<void> {
  // A name that looks like an option would be read as one.
  if (name.startsWith('-')) throw new GitError('A branch name can’t start with a dash.');
  await git(top, ['switch', '--quiet', ...(create ? ['--create'] : []), name], { isDetached: true });
}

export async function fetchRemote(top: string): Promise<void> {
  await git(top, ['fetch', '--quiet'], { isDetached: true });
}

export async function pull(top: string): Promise<void> {
  await git(top, ['pull', '--quiet', '--no-edit'], { isDetached: true });
}

/** The first push of a branch also links it to the branch of that name on the remote. */
export async function push(top: string): Promise<void> {
  const branch = await currentBranch(top);
  if (!branch) throw new GitError('No branch is checked out, so there is nothing to push.');
  const upstream = withoutNewline(await git(top, ['for-each-ref', '--format=%(upstream)', `refs/heads/${branch}`]));
  if (upstream) return void (await git(top, ['push', '--quiet'], { isDetached: true }));

  const remotes = (await git(top, ['remote'])).split('\n').filter(Boolean);
  const remote = remotes.includes('origin') ? 'origin' : remotes[0];
  if (!remote) throw new GitError('This repository has no remote yet. Add one in the terminal: git remote add origin <address>');
  await git(top, ['push', '--quiet', '--set-upstream', remote, `refs/heads/${branch}`], { isDetached: true });
}

export interface FileComparison {
  before: string;
  after: string;
}

const maxCompared = 5 * 1024 * 1024;

function comparable(bytes: Buffer): string {
  if (bytes.length > maxCompared) throw new GitError('This file is too large to compare here.');
  const text = decodeText(bytes);
  if (text === null) throw new GitError('This is not a text file, so it can’t be compared here.');
  return text;
}

/** Null when the file didn't exist there. */
async function storedText(top: string, object: string): Promise<string | null> {
  const id = await runGit(top, ['rev-parse', '--verify', '--quiet', '--end-of-options', object]).catch(() => null);
  return id && comparable(await runGit(top, ['cat-file', 'blob', id.toString().trim()]));
}

async function textOnDisk(path: string): Promise<string> {
  const stats = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  });
  if (!stats) return '';
  if (stats.isSymbolicLink()) return readlink(path); // Git stores the address of a link, not what it points to.
  if (!stats.isFile()) throw new GitError('This is a folder with its own repository. Open it to see its changes.');
  if (stats.size > maxCompared) throw new GitError('This file is too large to compare here.');
  return comparable(await readFile(path));
}

/** Staged changes compare the last commit with what is staged. Others compare what is staged with the file on disk. */
export async function compareFile(top: string, file: { path: string; oldPath?: string; isStaged: boolean }): Promise<FileComparison> {
  // In a conflict nothing is staged as such, and "2" is our side of it.
  const staged = (await storedText(top, `:0:${file.path}`)) ?? (file.isStaged ? null : await storedText(top, `:2:${file.path}`));
  if (!file.isStaged) return { before: staged ?? '', after: await textOnDisk(join(top, file.path)) };
  return { before: (await storedText(top, `HEAD:${file.oldPath ?? file.path}`)) ?? '', after: staged ?? '' };
}
