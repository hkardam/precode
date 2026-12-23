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
    const asha = await t.addUser('Asha', 'developer');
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
    const bela = await t.addUser('Bela', 'developer');
    const error = await failure(withToken().loginForToken({ email: bela.email, password: 'nope', tokenName: 'x' }));
    expect(error.code).toBe('wrong_credentials');
  });

  test('a check token can run checks and nothing else', async () => {
    const lead = await t.addUser('Lina', 'lead');
    const { secret } = await lead.api.createCheckToken({ name: 'delivery-api' });
    const api = withToken(secret);
    expect((await api.check({ taskKey: null, repo: null })).outcome).toBe('warning');
    const others = [api.me, api.tasks, api.tokens, () => api.createCheckToken({ name: 'more' })];
    for (const call of others) expect((await failure(call())).status).toBe(403);
  });

  test('expired, revoked and made-up tokens stop working', async () => {
    const lead = await t.addUser('Mira', 'lead');
    const expired = await lead.api.createCheckToken({ name: 'expired' });
    const revoked = await lead.api.createCheckToken({ name: 'revoked' });
    await t.db.update(apiTokens).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(apiTokens.id, expired.id));
    await lead.api.revokeToken(revoked.id);
    for (const secret of [expired.secret, revoked.secret, 'cadci_made-up']) {
      expect((await failure(withToken(secret).check({ taskKey: null, repo: null }))).status).toBe(401);
    }
  });

  test('only leads and admins manage CI tokens, and personal tokens stay private', async () => {
    const dev = await t.addUser('Dev', 'developer');
    const lead = await t.addUser('Neha', 'lead');
    const admin = await t.addUser('Jia', 'admin');
    expect((await failure(dev.api.createCheckToken({ name: 'mine' }))).status).toBe(403);

    const ci = await lead.api.createCheckToken({ name: 'shared' });
    const personal = await withToken().loginForToken({ email: dev.email, password, tokenName: 'laptop' });
    const seenBy = async (api: typeof admin.api) => (await api.tokens()).map((token) => token.id);
    expect(await seenBy(admin.api)).toContain(ci.id);
    expect(await seenBy(admin.api)).not.toContain(personal.id);
    expect(await seenBy(dev.api)).toEqual([personal.id]);

    expect((await failure(admin.api.revokeToken(personal.id))).status).toBe(404);
    expect((await failure(dev.api.revokeToken(ci.id))).status).toBe(404);
    await admin.api.revokeToken(ci.id);
    expect(await seenBy(lead.api)).not.toContain(ci.id);
  });
});

describe('checks', () => {
  test('need an approved solution for the right repo', async () => {
    const lead = await t.addUser('Omar', 'lead');
    const dev = await t.addUser('Pia', 'developer');
    const project = await t.addProject('Checks', ['delivery-web', 'delivery-api']);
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
    for (const status of ['approved', 'in_progress', 'done'] as const) expect(await outcome(status)).toBe('passed');
    expect(await outcome('approved', null)).toBe('passed');
    expect(await outcome('approved', 'shop/delivery-web')).toBe('warning');
    expect(await outcome('approved', 'my-delivery-api')).toBe('warning');
  });

  test('fail for a task that does not exist, and warn without one', async () => {
    const dev = await t.addUser('Qadir', 'developer');
    expect(await dev.api.check({ taskKey: 'CAD-99999', repo: null })).toEqual({
      outcome: 'failed',
      task: null,
      findings: [{ level: 'error', message: 'There is no task CAD-99999.' }],
    });
    expect((await dev.api.check({ taskKey: null, repo: null })).outcome).toBe('warning');
  });
});
