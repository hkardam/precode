import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createClient, type TaskStatus } from '@cadence/contracts';
import { eq } from 'drizzle-orm';
import { apiTokens, tasks } from '../src/db/schema.ts';
import { failure, password, startTestApp, webOrigin } from './harness.ts';

let t: Awaited<ReturnType<typeof startTestApp>>;
beforeAll(async () => {
  t = await startTestApp('tokens');
});
afterAll(() => t.stop());

/** The command line sends no cookie and no origin. */
const withToken = (token?: string) =>
  createClient({ baseUrl: webOrigin, token, fetch: async (url, init) => t.app.request(url, init) });

describe('tokens', () => {
  test('signing in from the command line gives a token that acts as its owner until sign-out', async () => {
    const asha = await t.addUser('Asha');
    const token = await withToken().loginForToken({ email: asha.email, password, tokenName: 'laptop' });
    const api = withToken(token.secret);
    expect(await api.me()).toEqual(await asha.api.me());
    expect(await api.tokens()).toEqual([expect.objectContaining({ id: token.id, name: 'laptop', scope: 'full' })]);

    const stored = await t.db.select().from(apiTokens);
    expect(JSON.stringify(stored)).not.toContain(token.secret);

    await api.logout();
    expect((await failure(api.me())).status).toBe(401);
    expect((await asha.api.me()).name).toBe('Asha');
  });

  test('a wrong password gives no token', async () => {
    const bela = await t.addUser('Bela');
    const error = await failure(withToken().loginForToken({ email: bela.email, password: 'nope', tokenName: 'x' }));
    expect(error.code).toBe('wrong_credentials');
  });

  test('a check token can run checks and nothing else', async () => {
    const lead = await t.addUser('Lina');
    const { secret } = await lead.api.createCheckToken({ name: 'delivery-api' });
    const api = withToken(secret);
    expect((await api.check({ taskKey: null, repo: null })).outcome).toBe('warning');
    const others = [api.me, api.tasks, api.tokens, () => api.createCheckToken({ name: 'more' })];
    for (const call of others) expect((await failure(call())).status).toBe(403);
  });

  test('expired, revoked and made-up tokens stop working', async () => {
    const lead = await t.addUser('Mira');
    const expired = await lead.api.createCheckToken({ name: 'expired' });
    const revoked = await lead.api.createCheckToken({ name: 'revoked' });
    await t.db.update(apiTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(apiTokens.id, expired.id));
    await lead.api.revokeToken(revoked.id);
    for (const secret of [expired.secret, revoked.secret, 'cadci_made-up']) {
      expect((await failure(withToken(secret).check({ taskKey: null, repo: null }))).status).toBe(401);
    }
  });

  test('people see and revoke only their own tokens', async () => {
    const dev = await t.addUser('Dev');
    const neha = await t.addUser('Neha');
    await t.addProject({ maintainer: neha, developer: dev }, { name: 'Shared' });
    const ci = await dev.api.createCheckToken({ name: 'ci' });
    const personal = await withToken().loginForToken({ email: dev.email, password, tokenName: 'laptop' });
    expect((await dev.api.tokens()).map((token) => token.id).sort()).toEqual([ci.id, personal.id].sort());
    expect(await neha.api.tokens()).toEqual([]);
    for (const { id } of [ci, personal]) expect((await failure(neha.api.revokeToken(id))).status).toBe(404);
  });
});

describe('checks', () => {
  test('need an approved solution for the right repo', async () => {
    const lead = await t.addUser('Omar');
    const dev = await t.addUser('Pia');
    const project = await t.addProject({ reviewer: lead, developer: dev }, { name: 'Checks' });
    const { key } = await lead.api.createTask({
      title: 'Delivery OTP',
      projectId: project.id,
      assigneeId: dev.id,
      reviewerId: lead.id,
      repos: ['delivery-api'],
    });
    const outcome = async (status: TaskStatus, repo: string | null = 'shop/delivery-api') => {
      await t.db.update(tasks).set({ status }).where(eq(tasks.number, Number(key.slice(4))));
      return (await dev.api.check({ taskKey: key.toLowerCase(), repo })).outcome;
    };
    for (const status of ['open', 'draft', 'submitted', 'changes'] as const) expect(await outcome(status)).toBe('failed');
    // Dragged to “ready”: nobody approved it.
    expect(await outcome('approved')).toBe('failed');
    await t.db.update(tasks).set({ approvedAt: new Date() }).where(eq(tasks.number, Number(key.slice(4))));
    for (const status of ['approved', 'in_progress', 'done'] as const) expect(await outcome(status)).toBe('passed');
    expect(await outcome('approved', null)).toBe('passed');
    expect(await outcome('approved', 'shop/delivery-web')).toBe('warning');
    expect(await outcome('approved', 'my-delivery-api')).toBe('warning');
  });

  test('fail for a task that does not exist, and warn without one', async () => {
    const dev = await t.addUser('Qadir');
    expect(await dev.api.check({ taskKey: 'CAD-99999', repo: null })).toEqual({
      outcome: 'failed',
      task: null,
      findings: [{ level: 'error', message: 'There is no task CAD-99999 in Qadir’s projects.' }],
    });
    expect((await dev.api.check({ taskKey: null, repo: null })).outcome).toBe('warning');
  });

  test('only see tasks in the projects of whoever made the token', async () => {
    const [rosa, sven, outsider] = [await t.addUser('Rosa'), await t.addUser('Sven'), await t.addUser('Tara')];
    const project = await t.addProject({ maintainer: rosa, developer: sven }, { name: 'Private' });
    const people = { assigneeId: sven.id, reviewerId: rosa.id };
    const { key } = await rosa.api.createTask({ title: 'Secret plan', projectId: project.id, ...people });
    const { secret } = await outsider.api.createCheckToken({ name: 'ci' });
    const seen = await withToken(secret).check({ taskKey: key, repo: null });
    expect(seen).toMatchObject({ outcome: 'failed', task: null });
    expect(JSON.stringify(seen)).not.toContain('Secret plan');
  });
});
