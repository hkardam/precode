import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { sessions } from '../src/db/schema.ts';
import { createLoginThrottle } from '../src/modules/auth/throttle.ts';
import { failure, password, startTestApp, webOrigin } from './harness.ts';

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp('auth');
});
afterAll(() => t.stop());

const post = (path: string, body: unknown, headers: Record<string, string> = {}) =>
  t.app.request(`${webOrigin}/api${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: webOrigin, ...headers },
    body: JSON.stringify(body),
  });

describe('sign-in', () => {
  test('signs in, stays signed in, and signs out on the server too', async () => {
    const asha = await t.addUser('Asha', 'developer');
    expect(await asha.api.me()).toEqual({ id: asha.id, name: 'Asha', email: asha.email, role: 'developer' });

    const cookie = asha.cookie();
    await asha.api.logout();
    const replayed = await t.app.request(`${webOrigin}/api/auth/me`, { headers: { cookie } });
    expect(replayed.status).toBe(401);
  });

  test('gives the same answer for a wrong password and an unknown email', async () => {
    await t.addUser('Bela', 'developer');
    const wrong = await post('/auth/login', { email: 'bela@precode.test', password: 'nope' });
    const unknown = await post('/auth/login', { email: 'nobody@precode.test', password: 'nope' });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  test('ignores capitals in the email', async () => {
    await t.addUser('Chitra', 'developer');
    expect((await post('/auth/login', { email: 'CHITRA@Precode.test', password })).status).toBe(200);
  });

  test('sets a cookie scripts cannot read, and stores only its hash', async () => {
    await t.addUser('Dev', 'developer');
    const response = await post('/auth/login', { email: 'dev@precode.test', password });
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    const token = cookie.split(';')[0]!.split('=')[1]!;
    const stored = await t.db.select().from(sessions);
    expect(stored.some((s) => s.tokenHash.includes(token))).toBe(false);
  });

  test('an expired session no longer works', async () => {
    const esha = await t.addUser('Esha', 'developer');
    await t.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await failure(esha.api.me())).status).toBe(401);
  });

  test('blocks requests that come from another site', async () => {
    const response = await post('/auth/login', { email: 'dev@precode.test', password }, { origin: 'https://evil.example' });
    expect(response.status).toBe(403);

    const farid = await t.addUser('Farid', 'developer');
    const withoutBody = await t.app.request(`${webOrigin}/api/auth/logout`, {
      method: 'POST',
      headers: { origin: 'null', cookie: farid.cookie() },
    });
    expect(withoutBody.status).toBe(403);
    expect((await farid.api.me()).name).toBe('Farid');
  });

  test('stops password guessing, then lets the person back in later', () => {
    let now = 0;
    const throttle = createLoginThrottle(() => now);
    for (let i = 0; i < 10; i++) {
      throttle.check('a@precode.test');
      throttle.fail('a@precode.test');
    }
    expect(() => throttle.check('a@precode.test')).toThrow('Too many');
    expect(() => throttle.check('b@precode.test')).not.toThrow();
    now = 16 * 60 * 1000;
    expect(() => throttle.check('a@precode.test')).not.toThrow();
  });
});

test('every route except sign-in and health needs a session', async () => {
  const id = crypto.randomUUID();
  const routes: [string, string][] = [
    ['GET', '/auth/me'],
    ['GET', '/dashboard'],
    ['GET', '/members'],
    ['GET', '/projects'],
    ['POST', '/projects'],
    ['GET', '/tasks'],
    ['POST', '/tasks'],
    ['GET', '/tasks/PRE-1'],
    ['PATCH', '/tasks/PRE-1'],
    ['PUT', '/tasks/PRE-1/solution'],
    ['POST', '/tasks/PRE-1/approve'],
    ['POST', `/notes/${id}/apply`],
  ];
  for (const [method, path] of routes) {
    const response = await t.app.request(`${webOrigin}/api${path}`, { method, headers: { origin: webOrigin } });
    expect(`${method} ${path} ${response.status}`).toBe(`${method} ${path} 401`);
  }
  expect((await t.app.request(`${webOrigin}/api/health`)).status).toBe(200);
});
