import { afterAll, expect, test } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { credentialsPath, deleteCredentials, readCredentials, saveCredentials } from './credentials.ts';

const home = mkdtempSync(join(tmpdir(), 'cadence-home-'));
const env = { XDG_CONFIG_HOME: home };
afterAll(() => rmSync(home, { recursive: true, force: true }));

test('saves a sign-in only its owner can read, then forgets it', async () => {
  expect(await readCredentials(env)).toBeNull();
  await saveCredentials(env, { server: 'https://a.example', token: 'one' });
  await saveCredentials(env, { server: 'https://b.example', token: 'two' });
  expect(await readCredentials(env)).toEqual({ server: 'https://b.example', token: 'two' });
  expect(readdirSync(dirname(credentialsPath(env)))).toEqual(['credentials.json']);
  if (process.platform !== 'win32') expect(statSync(credentialsPath(env)).mode & 0o777).toBe(0o600);

  await deleteCredentials(env);
  await deleteCredentials(env);
  expect(await readCredentials(env)).toBeNull();
});

test('treats a damaged file as signed out', async () => {
  await saveCredentials(env, { server: 'https://a.example', token: 'one' });
  for (const text of ['{"server":', '{"server":"https://a.example"}']) {
    writeFileSync(credentialsPath(env), text);
    expect(await readCredentials(env)).toBeNull();
  }
});
