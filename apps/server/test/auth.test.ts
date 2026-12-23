import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { eq } from 'drizzle-orm';
import { sessions, users } from '../src/db/schema.ts';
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

describe('sign-up', () => {
  const newcomer = { name: 'Gita Rao', email: 'gita@cadence.test', password };

  test('creates an account and signs in, starting without projects', async () => {
    const response = await post('/auth/sign-up', { ...newcomer, email: ' Gita@Cadence.test ' });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: expect.any(String), name: 'Gita Rao', email: 'gita@cadence.test' });

    const cookie = response.headers.get('set-cookie')!.split(';')[0]!;
    const projects = await t.app.request(`${webOrigin}/api/projects`, { headers: { cookie } });
    expect(await projects.json()).toEqual([]);
    expect((await post('/auth/login', { email: newcomer.email, password })).status).toBe(200);
  });

  test('allows one account per email, whatever its capitals, and keeps the first password', async () => {
    const again = await post('/auth/sign-up', { ...newcomer, email: 'GITA@cadence.test', password: 'another password' });
    expect(again.status).toBe(409);
    expect(again.headers.get('set-cookie')).toBeNull();
    expect(await again.json()).toMatchObject({ error: { code: 'email_taken' } });
    expect((await post('/auth/login', { email: newcomer.email, password })).status).toBe(200);
  });

  test('two sign-ups at the same moment create one account', async () => {
    const twin = { name: 'Hari', email: 'hari@cadence.test', password };
    const responses = await Promise.all([1, 2, 3, 4].map(() => post('/auth/sign-up', twin)));
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409, 409, 409]);
    expect(await t.db.select().from(users).where(eq(users.email, twin.email))).toHaveLength(1);
  });

  test('refuses a short password, a bad address and an empty name', async () => {
    for (const bad of [{ password: 'short' }, { email: 'gita' }, { name: '   ' }]) {
      const response = await post('/auth/sign-up', { ...newcomer, email: 'new@cadence.test', ...bad });
      expect(response.status).toBe(400);
    }
  });
});

describe('sign-in', () => {
  test('signs in, stays signed in, and signs out on the server too', async () => {
    const asha = await t.addUser('Asha');
    expect(await asha.api.me()).toEqual({ id: asha.id, name: 'Asha', email: asha.email });

    const cookie = asha.cookie();
    await asha.api.logout();
    const replayed = await t.app.request(`${webOrigin}/api/auth/me`, { headers: { cookie } });
    expect(replayed.status).toBe(401);
  });

  test('gives the same answer for a wrong password and an unknown email', async () => {
    await t.addUser('Bela');
    const wrong = await post('/auth/login', { email: 'bela@cadence.test', password: 'nope' });
    const unknown = await post('/auth/login', { email: 'nobody@cadence.test', password: 'nope' });
    expect([wrong.status, unknown.status]).toEqual([401, 401]);
    expect(await wrong.json()).toEqual(await unknown.json());
  });

  test('ignores capitals in the email', async () => {
    await t.addUser('Chitra');
    expect((await post('/auth/login', { email: 'CHITRA@Cadence.test', password })).status).toBe(200);
  });

  test('sets a cookie scripts cannot read, and stores only its hash', async () => {
    await t.addUser('Dev');
    const response = await post('/auth/login', { email: 'dev@cadence.test', password });
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('SameSite=Lax');
    const token = cookie.split(';')[0]!.split('=')[1]!;
    const stored = await t.db.select().from(sessions);
    expect(stored.some((s) => s.tokenHash.includes(token))).toBe(false);
  });

  test('an expired session no longer works', async () => {
    const esha = await t.addUser('Esha');
    await t.db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) });
    expect((await failure(esha.api.me())).status).toBe(401);
  });

  test('blocks requests that come from another site', async () => {
    const response = await post('/auth/login', { email: 'dev@cadence.test', password }, { origin: 'https://evil.example' });
    expect(response.status).toBe(403);

    const farid = await t.addUser('Farid');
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
      throttle.check('a@cadence.test');
      throttle.fail('a@cadence.test');
    }
    expect(() => throttle.check('a@cadence.test')).toThrow('Too many');
    expect(() => throttle.check('b@cadence.test')).not.toThrow();
    now = 16 * 60 * 1000;
    expect(() => throttle.check('a@cadence.test')).not.toThrow();
  });
});

test('every route except sign-in, sign-up, invitation links and health needs a session', async () => {
  const id = crypto.randomUUID();
  const routes: [string, string][] = [
    ['GET', '/auth/me'],
    ['GET', '/dashboard'],
    ['GET', '/projects'],
    ['POST', '/projects'],
    ['GET', `/projects/${id}/members`],
    ['POST', `/projects/${id}/members`],
    ['PATCH', `/projects/${id}/members/${id}`],
    ['DELETE', `/projects/${id}/members/${id}`],
    ['GET', `/projects/${id}/invites`],
    ['DELETE', `/projects/${id}/invites/${id}`],
    ['POST', '/invites/secret/accept'],
    ['GET', '/tasks'],
    ['POST', '/tasks'],
    ['GET', '/tasks/CAD-1'],
    ['PATCH', '/tasks/CAD-1'],
    ['PUT', '/tasks/CAD-1/solution'],
    ['POST', '/tasks/CAD-1/approve'],
    ['POST', `/notes/${id}/apply`],
  ];
  for (const [method, path] of routes) {
    const response = await t.app.request(`${webOrigin}/api${path}`, { method, headers: { origin: webOrigin } });
    expect(`${method} ${path} ${response.status}`).toBe(`${method} ${path} 401`);
  }
  expect((await t.app.request(`${webOrigin}/api/health`)).status).toBe(200);
});
