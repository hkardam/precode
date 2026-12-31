import { afterEach, beforeEach, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  commit,
  compareFile,
  createRepository,
  discard,
  listBranches,
  pull,
  push,
  repositoryRoot,
  stage,
  switchBranch,
  unstage,
  workingTree,
} from './working-tree.ts';

let root: string;
let repo: string;
const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const write = (name: string, content: string | Uint8Array) => writeFileSync(join(repo, name), content);
const read = (name: string) => readFileSync(join(repo, name), 'utf8');
const files = async () => (await workingTree(repo)).files.toSorted((a, b) => a.path.localeCompare(b.path));
function identify() {
  git('config', 'user.name', 'Test');
  git('config', 'user.email', 'test@example.test');
  git('config', 'commit.gpgsign', 'false');
}

beforeEach(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'cadence-tree-')));
  repo = join(root, 'repo');
  mkdirSync(repo);
  await createRepository(repo);
  git('symbolic-ref', 'HEAD', 'refs/heads/main');
  identify();
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

async function firstCommit() {
  write('a.txt', 'one\n');
  write('b name.txt', 'a\nb\nc\nd\ne\n');
  await stage(repo, ['a.txt', 'b name.txt']);
  await commit(repo, 'first');
}

test('finds the repository from a folder inside it', async () => {
  mkdirSync(join(repo, 'apps/web'), { recursive: true });
  expect(await repositoryRoot(join(repo, 'apps/web'))).toBe(repo);
  expect((await workingTree(join(repo, 'apps/web'))).prefix).toBe('apps/web/');
  expect((await workingTree(repo)).prefix).toBe('');
  expect(await repositoryRoot(root)).toBeNull();
});

test('stages and unstages before the first commit', async () => {
  write('a.txt', 'one\n');
  expect(await files()).toEqual([{ path: 'a.txt', staged: null, unstaged: '?' }]);
  await stage(repo, ['a.txt']);
  expect(await files()).toEqual([{ path: 'a.txt', staged: 'A', unstaged: null }]);
  await unstage(repo, ['a.txt']);
  expect(await files()).toEqual([{ path: 'a.txt', staged: null, unstaged: '?' }]);
  expect(read('a.txt')).toBe('one\n');
});

test('tells staged, unstaged, renamed and deleted files apart', async () => {
  await firstCommit();
  renameSync(join(repo, 'b name.txt'), join(repo, 'c name.txt'));
  await stage(repo, ['b name.txt', 'c name.txt']);
  write('a.txt', 'two\n');
  await stage(repo, ['a.txt']);
  write('a.txt', 'three\n');
  write('new\nline.txt', 'x');
  expect(await files()).toEqual([
    { path: 'a.txt', staged: 'M', unstaged: 'M' },
    { path: 'c name.txt', oldPath: 'b name.txt', staged: 'R', unstaged: null },
    { path: 'new\nline.txt', staged: null, unstaged: '?' },
  ]);
  expect(await compareFile(repo, { path: 'a.txt', isStaged: true })).toEqual({ before: 'one\n', after: 'two\n' });
  expect(await compareFile(repo, { path: 'a.txt', isStaged: false })).toEqual({ before: 'two\n', after: 'three\n' });
  const renamed = await compareFile(repo, { path: 'c name.txt', oldPath: 'b name.txt', isStaged: true });
  expect(renamed.before).toBe(renamed.after);

  await unstage(repo, ['b name.txt', 'c name.txt']);
  expect((await files()).slice(1, 3)).toEqual([
    { path: 'b name.txt', staged: null, unstaged: 'D' },
    { path: 'c name.txt', staged: null, unstaged: '?' },
  ]);
});

test('discards to what is staged, and brings deleted files back', async () => {
  await firstCommit();
  write('a.txt', 'staged\n');
  await stage(repo, ['a.txt']);
  write('a.txt', 'lost\n');
  rmSync(join(repo, 'b name.txt'));
  await discard(repo, ['a.txt', 'b name.txt']);
  expect(read('a.txt')).toBe('staged\n');
  expect(existsSync(join(repo, 'b name.txt'))).toBe(true);
});

test('treats a path as a name, not as a pattern', async () => {
  write('*.txt', 'star');
  write('other.txt', 'other');
  await stage(repo, ['*.txt']);
  expect(await files()).toEqual([
    { path: '*.txt', staged: 'A', unstaged: null },
    { path: 'other.txt', staged: null, unstaged: '?' },
  ]);
});

test('compares new, deleted, binary and conflicting files', async () => {
  await firstCommit();
  write('new.txt', 'new\n');
  expect(await compareFile(repo, { path: 'new.txt', isStaged: false })).toEqual({ before: '', after: 'new\n' });
  rmSync(join(repo, 'new.txt'));
  rmSync(join(repo, 'a.txt'));
  expect(await compareFile(repo, { path: 'a.txt', isStaged: false })).toEqual({ before: 'one\n', after: '' });
  await discard(repo, ['a.txt']);
  write('logo.bin', new Uint8Array([0, 1, 2]));
  expect(compareFile(repo, { path: 'logo.bin', isStaged: false })).rejects.toThrow('not a text file');

  await switchBranch(repo, 'other', { create: true });
  write('a.txt', 'theirs\n');
  await stage(repo, ['a.txt']);
  await commit(repo, 'theirs');
  await switchBranch(repo, 'main');
  write('a.txt', 'ours\n');
  await stage(repo, ['a.txt']);
  await commit(repo, 'ours');
  expect(() => git('merge', 'other')).toThrow();
  expect((await files())[0]).toEqual({ path: 'a.txt', staged: null, unstaged: 'U' });
  expect((await compareFile(repo, { path: 'a.txt', isStaged: false })).before).toBe('ours\n');
});

test('keeps the whole message, and explains why a commit failed', async () => {
  write('a.txt', 'one\n');
  await stage(repo, ['a.txt']);
  await commit(repo, '--amend "quoted"\n\n# not a comment');
  expect(git('log', '-1', '--format=%B').trim()).toBe('--amend "quoted"\n\n# not a comment');
  expect(commit(repo, 'again')).rejects.toThrow('nothing to commit');
});

test('publishes a branch, then pulls and pushes', async () => {
  await firstCommit();
  expect(push(repo)).rejects.toThrow('no remote yet');
  const remote = join(root, 'remote.git');
  git('init', '-q', '--bare', '-b', 'main', remote);
  git('remote', 'add', 'origin', remote);
  await push(repo);
  expect(await workingTree(repo)).toMatchObject({ branch: 'main', upstream: 'origin/main', ahead: 0, behind: 0 });

  const first = repo;
  git('clone', '-q', remote, join(root, 'second'));
  repo = join(root, 'second');
  identify();
  git('checkout', '-q', '-b', 'feature/x');
  git('push', '-q', 'origin', 'feature/x');
  git('checkout', '-q', 'main');
  write('a.txt', 'two\n');
  await stage(repo, ['a.txt']);
  await commit(repo, 'second');
  expect((await workingTree(repo)).ahead).toBe(1);
  await push(repo);

  repo = first;
  await pull(repo);
  expect(read('a.txt')).toBe('two\n');
  expect(await listBranches(repo)).toEqual([
    { name: 'main', isRemote: false },
    { name: 'feature/x', isRemote: true },
  ]);
  await switchBranch(repo, 'feature/x');
  expect(await workingTree(repo)).toMatchObject({ branch: 'feature/x', upstream: 'origin/feature/x' });
  expect(switchBranch(repo, '--detach', { create: true })).rejects.toThrow('dash');
});
