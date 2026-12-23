import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import type { CheckResult } from '@cadence/contracts';
import { readCredentials, saveCredentials } from '@cadence/workspace';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { run } from './cli.ts';
import { serverAddress } from './connect.ts';
import { clean, type Io } from './io.ts';

const root = mkdtempSync(join(tmpdir(), 'cadence-cli-'));
const id = '0b8f3c1e-6f0d-4c59-9d9e-3f1f6f3f7a10';
const at = '2026-12-23T10:00:00.000Z';
const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...args], {
    cwd: root,
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_SYSTEM: '/dev/null' },
  });

beforeAll(() => {
  git('init', '-q', '-b', 'main');
  writeFileSync(join(root, 'a.ts'), 'one\n');
  git('add', '-A');
  git('commit', '-qm', 'first');
  git('checkout', '-qb', 'cad-147-otp');
  writeFileSync(join(root, 'a.ts'), 'one\ntwo\n');
  git('commit', '-qam', 'work');
});
afterAll(() => rmSync(root, { recursive: true, force: true }));

let requests: { url: string; method: string; token: string | null; body: unknown }[];
let output: string[];
let answers: Record<string, string>;
let replies: Record<string, unknown>;
const configFolder = join(root, 'config');

beforeEach(() => {
  requests = [];
  output = [];
  answers = {};
  replies = {};
  rmSync(configFolder, { recursive: true, force: true });
});

const io = (env: Io['env'] = {}): Io => ({
  env: { XDG_CONFIG_HOME: configFolder, ...env },
  cwd: root,
  color: false,
  interactive: !env.CI,
  print: (line) => output.push(line),
  printError: (line) => output.push(`! ${line}`),
  ask: async (question) => answers[question.split(/[ :]/)[0]!] ?? '',
  fetch: async (url, init) => {
    const { pathname } = new URL(url);
    const body = init.body ? JSON.parse(String(init.body)) : undefined;
    requests.push({ url, method: init.method!, token: new Headers(init.headers).get('authorization'), body });
    const reply = replies[pathname];
    if (reply === undefined) return new Response(null, { status: 204 });
    return reply instanceof Response ? reply : Response.json(reply);
  },
});
const signedIn = { CADENCE_URL: 'https://cadence.example', CADENCE_TOKEN: 'cadci_secret' };

describe('check', () => {
  const result = (outcome: CheckResult['outcome'], findings: CheckResult['findings'] = []): CheckResult => ({
    outcome,
    task: { key: 'CAD-147', title: 'Delivery OTP', status: 'approved' },
    findings,
  });

  test('finds the task from the branch and passes', async () => {
    replies['/api/checks'] = result('passed');
    expect(await run(['check'], io(signedIn))).toBe(0);
    expect(requests).toEqual([
      {
        url: 'https://cadence.example/api/checks',
        method: 'POST',
        token: 'Bearer cadci_secret',
        body: { taskKey: 'CAD-147', repo: null },
      },
    ]);
    expect(output).toEqual([
      'CAD-147 Delivery OTP (Approved)',
      '1 file changed, +1 -0 since main',
      'Check passed.',
    ]);
  });

  test('exits with 1 when it fails and 2 for a warning', async () => {
    replies['/api/checks'] = result('failed', [{ level: 'error', message: 'Not approved yet.' }]);
    expect(await run(['check'], io(signedIn))).toBe(1);
    expect(output).toContain('Error: Not approved yet.');
    replies['/api/checks'] = result('warning', [{ level: 'warning', message: 'Other repo.' }]);
    expect(await run(['check'], io(signedIn))).toBe(2);
  });

  test('reads the merge request in GitLab CI, and falls back to its title', async () => {
    replies['/api/checks'] = result('passed');
    const ci = {
      ...signedIn,
      CI: 'true',
      CI_PROJECT_PATH: 'shop/delivery-api',
      CI_MERGE_REQUEST_DIFF_BASE_SHA: git('rev-parse', 'main').toString().trim(),
      CI_MERGE_REQUEST_SOURCE_BRANCH_NAME: 'hotfix',
      CI_MERGE_REQUEST_TITLE: 'Add OTP (cad-12)',
      CI_MERGE_REQUEST_TARGET_BRANCH_NAME: 'main',
    };
    expect(await run(['check'], io(ci))).toBe(0);
    expect(requests[0]?.body).toEqual({ taskKey: 'CAD-12', repo: 'shop/delivery-api' });

    expect(await run(['check'], io({ ...ci, CI_MERGE_REQUEST_DIFF_BASE_SHA: 'f'.repeat(40) }))).toBe(3);
    expect(output.at(-1)).toContain('GIT_DEPTH');
  });

  test('has nothing to say about a branch without commits', async () => {
    expect(await run(['check', '--base', 'HEAD'], io())).toBe(0);
    expect(requests).toEqual([]);
  });

  test('exits with 3 when it could not run, and says why', async () => {
    const cases: [string[], Io['env'], string][] = [
      [['check'], {}, 'cadence login'],
      [['check', '--task', 'nope'], signedIn, 'not a task key'],
      [['check', '--nope'], signedIn, "'--nope'"],
      [['check'], { CADENCE_URL: 'https://cadence.example' }, 'Not set: CADENCE_TOKEN.'],
      [['check'], { ...signedIn, CI: 'true' }, 'merge request pipelines'],
      [['fly'], {}, 'Unknown command: fly'],
    ];
    for (const [args, env, message] of cases) {
      expect(await run(args, io(env))).toBe(3);
      expect(output.at(-1)).toContain(message);
    }
    replies['/api/checks'] = Response.json({ error: { code: 'unauthenticated', message: '' } }, { status: 401 });
    expect(await run(['check'], io(signedIn))).toBe(3);
    expect(output.at(-1)).toContain('expired or revoked');
    replies['/api/checks'] = new Response('<html>');
    expect(await run(['check'], io(signedIn))).toBe(3);
    expect(output.at(-1)).toContain('unexpected answer');
  });
});

describe('signing in', () => {
  const newToken = {
    id,
    name: 'laptop',
    scope: 'full',
    owner: { id, name: 'Neha S.' },
    createdAt: at,
    lastUsedAt: null,
    expiresAt: at,
    secret: 'cad_new',
  };

  test('saves the token, never the password, and revokes the one it replaces', async () => {
    await saveCredentials({ XDG_CONFIG_HOME: configFolder }, { server: 'https://old.example', token: 'cad_old' });
    answers = { Server: 'cadence.example', Email: 'neha@example.test', Password: ' spaces kept ' };
    replies['/api/auth/token'] = newToken;
    replies['/api/auth/me'] = { id, name: 'Neha S.', email: 'neha@example.test', role: 'lead' };

    expect(await run(['login'], io())).toBe(0);
    expect(requests[0]?.body).toMatchObject({ email: 'neha@example.test', password: ' spaces kept ' });
    expect(requests).toContainEqual(
      expect.objectContaining({ url: 'https://old.example/api/auth/logout', token: 'Bearer cad_old' }),
    );
    expect(await readCredentials({ XDG_CONFIG_HOME: configFolder })).toEqual({
      server: 'https://cadence.example',
      token: 'cad_new',
    });
    expect(output).toEqual(['Signed in to https://cadence.example as Neha S. (Lead/Reviewer).']);
  });

  test('signs out here even when the server is unreachable', async () => {
    await saveCredentials({ XDG_CONFIG_HOME: configFolder }, { server: 'https://cadence.example', token: 'cad_old' });
    const offline = { ...io(), fetch: () => Promise.reject(new TypeError('offline')) };
    expect(await run(['logout'], offline)).toBe(0);
    expect(output.at(-1)).toContain('stays valid');
    expect(await readCredentials({ XDG_CONFIG_HOME: configFolder })).toBeNull();
  });

  test('refuses to ask questions in CI', async () => {
    expect(await run(['login'], io({ CI: 'true' }))).toBe(3);
    expect(output.at(-1)).toContain('needs a terminal');
  });
});

test('sends secrets only over https, except to this computer', () => {
  expect(serverAddress('cadence.example/some/page')).toBe('https://cadence.example');
  expect(serverAddress('http://localhost:4100')).toBe('http://localhost:4100');
  for (const address of ['http://cadence.example', 'http://localhost.evil.example', '', 'https://']) {
    expect(() => serverAddress(address)).toThrow();
  }
});

test('strips terminal control codes from names', () => {
  expect(clean('Fix\u001B[2J\u001B]0;gone\u0007 it\nnow')).toBe('Fix [2J ]0;gone  it now');
});
