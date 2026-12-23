import { afterAll, beforeAll, expect, test } from 'bun:test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { assertRepository, changedFiles, currentBranch, defaultBase, repoName } from './git.ts';

const root = mkdtempSync(join(tmpdir(), 'cadence-git-'));
const repo = join(root, 'repo');
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...args], {
    cwd: existsSync(repo) ? repo : root,
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
const write = (name: string, content: string | Uint8Array) => writeFileSync(join(repo, name), content);
const commit = (message: string) => {
  git('add', '-A');
  git('commit', '-qm', message);
};

beforeAll(() => {
  git('init', '-q', '-b', 'main', repo);
  write('kept.ts', 'one\ntwo\n');
  write('old name.ts', 'a\nb\nc\nd\ne\nf\n');
  commit('first');
  git('checkout', '-qb', 'cad-147-otp');
  write('kept.ts', 'one\n2\nthree\n');
  write('tab\tname.ts', 'x\n');
  write('logo.bin', new Uint8Array([0, 1, 2, 0]));
  renameSync(join(repo, 'old name.ts'), join(repo, 'new name.ts'));
  commit('work');
  git('checkout', '-q', 'main');
  write('later.ts', 'someone else\n');
  commit('later work on main');
  git('checkout', '-q', 'cad-147-otp');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

test('lists only what the branch changed', async () => {
  const files = await changedFiles(repo, 'main', 'HEAD');
  expect(files.toSorted((a, b) => a.path.localeCompare(b.path))).toEqual([
    { path: 'kept.ts', added: 2, deleted: 1 },
    { path: 'logo.bin', added: null, deleted: null },
    { path: 'new name.ts', added: 0, deleted: 0 },
    { path: 'tab\tname.ts', added: 1, deleted: 0 },
  ]);
});

test('knows the branch, the base and the repository', async () => {
  expect(await currentBranch(repo)).toBe('cad-147-otp');
  expect(await defaultBase(repo)).toBe('main');
  expect(await repoName(repo)).toBeNull();
  for (const url of ['git@gitlab.com:shop/delivery-api.git', 'https://gitlab.com/shop/delivery-api/']) {
    git('config', 'remote.origin.url', url);
    expect(await repoName(repo)).toBe('delivery-api');
  }
});

test('explains a missing commit and a folder without git', async () => {
  expect(changedFiles(repo, 'nope', 'HEAD')).rejects.toThrow('Commit nope is not in this copy');
  expect(assertRepository(root)).rejects.toThrow('not a git repository');
});

test('never treats a branch name as a git option', async () => {
  expect(changedFiles(repo, '--output=stolen.txt', 'HEAD')).rejects.toThrow('is not in this copy');
  expect(existsSync(join(repo, 'stolen.txt'))).toBe(false);
});
