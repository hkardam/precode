import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { channelKindOf, createSection, type Section } from '@cadence/contracts';
import { eq, type SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { calendarEvents, calendars, channels, outbox, projects, tasks, trackers } from '../src/db/schema.ts';
import { syncCalendars } from '../src/modules/integrations/calendar.ts';
import { createChannelMessenger } from '../src/modules/integrations/channels.ts';
import { localTime, queueReminders } from '../src/modules/integrations/reminders.ts';
import { deliverNext } from '../src/modules/notices/delivery.ts';
import { failure, startTestApp, webOrigin } from './harness.ts';

type Call = { method: string; url: string; headers: Headers; body: string };
let calls: Call[] = [];
/** Answers for the services outside, by the start of "METHOD url". The first match wins. */
let answers: [string, (call: Call) => Response][] = [];
const on = (start: string, answer: (call: Call) => Response) => void answers.unshift([start, answer]);

async function send(url: string, init: RequestInit = {}) {
  const call = { method: init.method ?? 'GET', url, headers: new Headers(init.headers), body: String(init.body ?? '') };
  calls.push(call);
  const found = answers.find(([start]) => `${call.method} ${url}`.startsWith(start));
  if (!found) throw new Error(`Unexpected call to ${call.method} ${url}`);
  return found[1](call);
}
const json = (body: unknown, status = 200) => Response.json(body, { status });
const sent = (start: string) => calls.filter((call) => `${call.method} ${call.url}`.startsWith(start));

const slackHook = 'https://hooks.slack.com/services/T1/B1/secret';
const googleHook = 'https://chat.googleapis.com/v1/spaces/AAA/messages?key=k&token=t';
const discordHook = 'https://discord.com/api/webhooks/123/abc';
const calendarApi = 'https://www.googleapis.com/calendar/v3/calendars';
const scope = 'https://www.googleapis.com/auth/calendar.app.created';

let t: Awaited<ReturnType<typeof startTestApp>>;
let neha: Awaited<ReturnType<typeof t.addUser>>;
let aarav: typeof neha;
let jia: typeof neha;
let project: Awaited<ReturnType<typeof t.addProject>>;
const errors: unknown[] = [];

beforeAll(async () => {
  t = await startTestApp('integrations', send);
  [neha, aarav, jia] = await Promise.all([t.addUser('Neha'), t.addUser('Aarav'), t.addUser('Jia')]);
});
async function fresh() {
  project = await t.addProject({ maintainer: neha, developer: aarav });
}
afterEach(async () => {
  calls = [];
  answers = [];
  await t.db.delete(outbox);
  expect(errors.splice(0)).toEqual([]);
  expect(t.errors.splice(0)).toEqual([]);
});
afterAll(() => t.stop());

const count = async (table: PgTable, where?: SQL) => (await t.db.select().from(table).where(where)).length;

const newTask = (title: string, dueOn: string | null = null) =>
  neha.api.createTask({ title, projectId: project.id, assigneeId: aarav.id, reviewerId: neha.id, dueOn });

async function deliver() {
  const messenger = createChannelMessenger(
    { db: t.db, sealer: t.sealer, send },
    { webOrigin, logError: (error) => errors.push(error) },
  );
  while (await deliverNext(t.db, [messenger], (error) => errors.push(error)));
}
const texts = () =>
  calls.filter(({ method }) => method === 'POST').map(({ body }) => {
    const parsed = JSON.parse(body) as { text?: string; content?: string };
    return parsed.text ?? parsed.content ?? '';
  });

async function approved(title: string) {
  const task = await newTask(title);
  const section = { ...createSection('text'), title: 'Approach', body: 'Do it.' } as Section;
  const saved = await aarav.api.saveSolution(task.key, { version: task.version, sections: [section] });
  await aarav.api.submit(task.key, { version: saved.version });
  await neha.api.approve(task.key, { version: saved.version });
  return task;
}

describe('access', () => {
  test('only maintainers see or change integrations', async () => {
    await fresh();
    const bot = { mode: 'off', remindHour: 9, timeZone: 'UTC' } as const;
    const attempts = (api: typeof neha.api) => [
      () => api.integrations(project.id),
      () => api.updateBot(project.id, bot),
      () => api.addChannel(project.id, { name: 'x', webhookUrl: slackHook }),
      () => api.removeChannel(project.id, crypto.randomUUID()),
      () => api.unlinkSlackApp(project.id),
      () => api.connectCalendar(project.id),
      () => api.disconnectCalendar(project.id),
      () => api.addTracker(project.id, { provider: 'github', path: 'a/b' }),
      () => api.removeTracker(project.id, crypto.randomUUID()),
      () => api.importIssues(project.id, crypto.randomUUID(), { assigneeId: aarav.id, reviewerId: neha.id }),
    ];
    for (const attempt of attempts(aarav.api)) expect((await failure(attempt())).status).toBe(403);
    for (const attempt of attempts(jia.api)) expect((await failure(attempt())).status).toBe(404);
    expect(calls).toEqual([]);
  });
});

describe('channels', () => {
  test('only real webhook addresses are accepted', () => {
    expect([slackHook, googleHook, discordHook].map(channelKindOf)).toEqual(['slack', 'google_chat', 'discord']);
    for (const address of [
      'http://hooks.slack.com/services/T1/B1/x',
      'https://hooks.slack.com.evil.example/services/T1/B1/x',
      'https://hooks.slack.com@evil.example/services/x',
      'https://hooks.slack.com:8443/services/x',
      'https://chat.googleapis.com/v1/spaces/AAA/members',
      'https://discord.com/api/webhooks/123/abc/../../../users/@me',
      'http://127.0.0.1:4100/api',
      'nonsense',
    ]) {
      expect(channelKindOf(address)).toBeNull();
    }
  });

  test('a channel is tested before it is saved, and its address is never sent back', async () => {
    await fresh();
    on(`POST ${slackHook}`, () => new Response('no_service', { status: 404 }));
    const input = { name: '#delivery', webhookUrl: slackHook };
    expect(await failure(neha.api.addChannel(project.id, input))).toMatchObject({ status: 409, code: 'no_answer' });
    expect(await count(channels)).toBe(0);

    on(`POST ${slackHook}`, () => new Response('ok'));
    const result = await neha.api.addChannel(project.id, input);
    expect(result.channels).toMatchObject([{ kind: 'slack', name: '#delivery' }]);
    expect(JSON.stringify(result)).not.toContain('secret');
    const [row] = await t.db.select().from(channels);
    expect(row!.webhookSealed).not.toContain('hooks.slack.com');

    expect((await neha.api.removeChannel(project.id, result.channels[0]!.id)).channels).toEqual([]);
  });

  test('approvals reach every channel, and one that fails is retried alone', async () => {
    await fresh();
    for (const url of [slackHook, googleHook, discordHook]) on(`POST ${url}`, () => new Response('ok'));
    for (const webhookUrl of [slackHook, googleHook, discordHook]) {
      await neha.api.addChannel(project.id, { name: 'team', webhookUrl });
    }
    calls = [];
    on(`POST ${googleHook}`, () => new Response('', { status: 503 }));
    const task = await approved('Ping <!channel> <users/all> @everyone');
    await deliver();
    expect(errors.splice(0)).toHaveLength(1);
    expect(sent(`POST ${slackHook}`)).toHaveLength(1);

    on(`POST ${googleHook}`, () => new Response('ok'));
    await t.db.update(outbox).set({ availableAt: new Date(0) });
    await deliver();
    expect(sent(`POST ${slackHook}`)).toHaveLength(1);
    expect(sent(`POST ${googleHook}`)).toHaveLength(2);
    expect(sent(`POST ${discordHook}`)).toHaveLength(1);
    for (const text of texts()) {
      expect(text).toContain(task.key);
      expect(text).not.toMatch(/<!channel>|<users\/all>/);
    }
    // Only Discord would act on @everyone.
    expect(sent(`POST ${discordHook}`)[0]!.body).toContain('"allowed_mentions":{"parse":[]}');
  });
});

describe('bot', () => {
  test('speaks up only when it is allowed to', async () => {
    await fresh();
    on(`POST ${slackHook}`, () => new Response('ok'));
    await neha.api.addChannel(project.id, { name: 'team', webhookUrl: slackHook });
    calls = [];
    for (const mode of ['only_reply', 'off'] as const) {
      await neha.api.updateBot(project.id, { mode, remindHour: 9, timeZone: 'Asia/Kolkata' });
      await approved(`Quiet ${mode}`);
      await t.db.insert(outbox).values({ remindProjectId: project.id });
      await deliver();
    }
    expect(calls).toEqual([]);
    expect((await neha.api.integrations(project.id)).bot).toEqual({ mode: 'off', remindHour: 9, timeZone: 'Asia/Kolkata' });
    const wrong = { mode: 'off', remindHour: 9, timeZone: 'Mars/Base' } as const;
    expect((await failure(neha.api.updateBot(project.id, wrong))).status).toBe(400);
  });

  test('reminds once on a working day, at the project’s own time', async () => {
    await fresh();
    await t.db.update(projects).set({ botMode: 'off' });
    await neha.api.updateBot(project.id, { mode: 'auto_remind', remindHour: 9, timeZone: 'Asia/Kolkata' });
    const queued = async (at: string) => {
      await queueReminders(t.db, new Date(at));
      return count(outbox);
    };
    // 09:00 in India is 03:30 in UTC. 5 January 2026 is a Monday.
    expect(await queued('2026-01-04T03:40:00Z')).toBe(0);
    expect(await queued('2026-01-05T03:20:00Z')).toBe(0);
    expect(await queued('2026-01-05T09:00:00Z')).toBe(0);
    await Promise.all([queued('2026-01-05T03:40:00Z'), queued('2026-01-05T03:40:00Z')]);
    expect(await queued('2026-01-05T04:40:00Z')).toBe(1);
    expect(await queued('2026-01-06T03:40:00Z')).toBe(2);
  });

  test('lists what is late, due or waiting, and stays silent when there is nothing', async () => {
    await fresh();
    on(`POST ${slackHook}`, () => new Response('ok'));
    await neha.api.addChannel(project.id, { name: 'team', webhookUrl: slackHook });
    await newTask('No date');
    await t.db.delete(outbox);
    await t.db.insert(outbox).values({ remindProjectId: project.id });
    calls = [];
    await deliver();
    expect(calls).toEqual([]);

    await newTask('Late one', '2020-01-01');
    await newTask('Now', localTime('UTC', new Date()).day);
    await newTask('Much later', '2099-01-01');
    await t.db.delete(outbox);
    await t.db.insert(outbox).values({ remindProjectId: project.id });
    await deliver();
    const [text] = texts();
    expect(text).toContain('Late one (overdue · Aarav)');
    expect(text).toContain('Now (due today · Aarav)');
    expect(text).not.toMatch(/Much later|No date/);
  });
});

describe('google calendar', () => {
  const callback = (user: typeof neha, query: Record<string, string>) =>
    t.app.request(`/api/google/callback?${new URLSearchParams(query)}`, { headers: { cookie: user.cookie() } });
  const sync = () =>
    syncCalendars({ db: t.db, sealer: t.sealer, google: t.google, webOrigin, logError: (e) => errors.push(e) });

  async function connect() {
    on('POST https://oauth2.googleapis.com/token', () =>
      json({ access_token: 'access', refresh_token: 'refresh-secret', scope }),
    );
    on(`POST ${calendarApi}`, () => json({ id: 'made@group.calendar.google.com' }));
    on(`POST ${calendarApi}/`, () => json({}));
    on(`DELETE ${calendarApi}/`, () => new Response(null, { status: 204 }));
    const approval = new URL((await neha.api.connectCalendar(project.id)).url);
    expect(approval.searchParams.get('scope')).toBe(scope);
    return approval.searchParams.get('state')!;
  }

  test('connects, follows due dates, and cleans up after removed tasks', async () => {
    await fresh();
    const state = await connect();
    const response = await callback(neha, { state, code: 'code' });
    expect(response.headers.get('location')).toBe(`${webOrigin}/projects/${project.id}/integrations?calendar=connected`);
    const [saved] = await t.db.select().from(calendars);
    expect(saved!.refreshTokenSealed).not.toContain('refresh-secret');
    expect(JSON.stringify(await neha.api.integrations(project.id))).not.toContain('secret');

    const task = await newTask('Ship it', '2026-03-31');
    await newTask('Someday');
    await sync();
    const [event, ...others] = sent(`POST ${calendarApi}/`);
    expect(others).toEqual([]);
    expect(JSON.parse(event!.body)).toMatchObject({
      id: `cadence${task.key.split('-')[1]}`,
      summary: `${task.key} Ship it`,
      start: { date: '2026-03-31' },
      end: { date: '2026-04-01' },
    });

    calls = [];
    await sync();
    expect(calls).toEqual([]);

    // Google keeps deleted ids, so an existing one is updated instead.
    on(`POST ${calendarApi}/`, () => json({}, 409));
    on(`PUT ${calendarApi}/`, () => json({}));
    await neha.api.updateTask(task.key, { dueOn: '2026-04-02' });
    await sync();
    expect(sent(`PUT ${calendarApi}/`)).toHaveLength(1);

    await neha.api.removeAllTasks(project.id, { confirmName: project.name });
    await sync();
    expect(sent(`DELETE ${calendarApi}/`)).toHaveLength(1);
    expect(await count(calendarEvents)).toBe(0);
    await neha.api.disconnectCalendar(project.id);
  });

  test('refuses a link that someone else started, was changed, or was not approved', async () => {
    await fresh();
    const state = await connect();
    const outcome = async (user: typeof neha, query: Record<string, string>) =>
      new URL((await callback(user, query)).headers.get('location')!).searchParams.get('calendar');
    expect(await outcome(aarav, { state, code: 'code' })).toBe('failed');
    expect(await outcome(neha, { state: `${state}x`.replace(/^./, 'A'), code: 'code' })).toBe('failed');
    expect(await outcome(neha, { state, error: 'access_denied' })).toBe('denied');
    on('POST https://oauth2.googleapis.com/token', () => json({ access_token: 'a', refresh_token: 'r', scope: 'email' }));
    expect(await outcome(neha, { state, code: 'code' })).toBe('denied');
    expect(await count(calendars)).toBe(0);
  });

  test('says when Google ended the access, and keeps the calendar when connecting again', async () => {
    await fresh();
    const state = await connect();
    await callback(neha, { state, code: 'code' });
    await newTask('Dated', '2026-05-01');
    on('POST https://oauth2.googleapis.com/token', () => json({ error: 'invalid_grant' }, 400));
    await sync();
    expect((await neha.api.integrations(project.id)).calendar.connection?.problem).toContain('Connect it again');

    calls = [];
    on(`GET ${calendarApi}/`, () => json({}));
    await callback(neha, { state: await connect(), code: 'code' });
    expect(calls.filter(({ method, url }) => method === 'POST' && url === calendarApi)).toEqual([]);
    expect((await neha.api.integrations(project.id)).calendar.connection?.problem).toBeNull();
    await neha.api.disconnectCalendar(project.id);
  });
});

describe('issue trackers', () => {
  const issue = (number: number, more = {}) => ({
    html_url: `https://github.com/shop/api/issues/${number}`,
    title: `Issue ${number}`,
    body: null,
    labels: [{ name: 'bug' }, 'bug', { name: 'x'.repeat(60) }],
    ...more,
  });

  test('imports open GitHub issues once, without pull requests or messages', async () => {
    await fresh();
    on('GET https://api.github.com/repos/shop/api/issues', ({ url }) =>
      json(
        new URL(url).searchParams.get('page') === '1'
          ? Array.from({ length: 100 }, (_, n) => issue(n + 1, n === 0 ? { pull_request: {} } : {}))
          : [issue(101)],
      ),
    );
    const added = await neha.api.addTracker(project.id, { provider: 'github', path: 'shop/api', token: 'gh-secret' });
    expect(JSON.stringify(added)).not.toContain('gh-secret');
    expect(sent('GET ')[0]!.headers.get('authorization')).toBe('Bearer gh-secret');
    expect((await t.db.select().from(trackers))[0]!.tokenSealed).not.toContain('gh-secret');
    const again = neha.api.addTracker(project.id, { provider: 'github', path: 'Shop/API' });
    on('GET https://api.github.com/repos/Shop/API/issues', () => json([]));
    expect((await failure(again)).code).toBe('already_connected');

    const people = { assigneeId: aarav.id, reviewerId: neha.id };
    const id = added.trackers[0]!.id;
    expect(await neha.api.importIssues(project.id, id, people)).toEqual({ imported: 100, known: 0, isPartial: false });
    expect(await neha.api.importIssues(project.id, id, people)).toEqual({ imported: 0, known: 100, isPartial: false });
    expect(await count(outbox)).toBe(0);
    const [task] = await neha.api.tasks({ projectId: project.id, search: 'Issue 101' });
    expect(task).toMatchObject({ sourceUrl: 'https://github.com/shop/api/issues/101', assignee: { name: 'Aarav' } });
    expect(task!.tags.map(({ name }) => name)).toEqual(['bug', 'x'.repeat(40)]);
    const [{ tags } = { tags: null }] = (await neha.api.projects()).filter(({ id }) => id === project.id);
    expect(tags?.map(({ name }) => name)).toEqual(['bug', 'x'.repeat(40)]);

    const same = { assigneeId: neha.id, reviewerId: neha.id };
    expect((await failure(neha.api.importIssues(project.id, id, same))).status).toBe(400);
  });

  test('reads GitLab, including nested groups', async () => {
    await fresh();
    on('GET https://gitlab.com/api/v4/projects/shop%2Fweb%2Fapp/issues', () =>
      json([
        {
          web_url: 'https://gitlab.com/shop/web/app/-/issues/3',
          title: 'Fix',
          description: 'Now',
          labels: [],
          due_date: '2026-02-03',
        },
      ]),
    );
    const { trackers: found } = await neha.api.addTracker(project.id, { provider: 'gitlab', path: 'shop/web/app' });
    await neha.api.importIssues(project.id, found[0]!.id, { assigneeId: aarav.id, reviewerId: neha.id });
    expect(await neha.api.tasks({ projectId: project.id })).toMatchObject([{ title: 'Fix', dueOn: '2026-02-03' }]);
  });

  test('explains what went wrong, and saves nothing', async () => {
    await fresh();
    const add = (path: string) => failure(neha.api.addTracker(project.id, { provider: 'github', path }));
    for (const path of ['justone', '../../user', 'a/..', 'a/b/c', 'a/b?x=1']) expect((await add(path)).status).toBe(400);
    expect(calls).toEqual([]);
    on('GET https://api.github.com/', () => json({}, 404));
    expect((await add('shop/api')).message).toContain('needs an access token');
    on('GET https://api.github.com/', () => new Response(null, { status: 301 }));
    expect((await add('shop/api')).message).toContain('has moved');
    expect(await count(trackers, eq(trackers.projectId, project.id))).toBe(0);
  });
});

describe('project settings and activity', () => {
  test('maintainers edit a project, others can’t', async () => {
    await fresh();
    await neha.api.updateProject(project.id, { name: 'Renamed', repos: ['a', 'a', 'b'] });
    expect((await neha.api.projects()).find(({ id }) => id === project.id)).toMatchObject({
      name: 'Renamed',
      repos: ['a', 'b'],
    });
    const other = await t.addProject({ maintainer: neha }, { name: 'Other' });
    expect((await failure(neha.api.updateProject(project.id, { name: 'other' }))).code).toBe('name_taken');
    await neha.api.updateProject(other.id, { name: 'OTHER' });
    expect((await failure(aarav.api.updateProject(project.id, { name: 'Mine' }))).status).toBe(403);
    expect((await failure(jia.api.updateProject(project.id, { name: 'Mine' }))).status).toBe(404);
  });

  test('removing issues or the project needs a maintainer and the exact name', async () => {
    await fresh();
    const kept = await t.addProject({ maintainer: neha, developer: aarav }, { name: 'Kept' });
    await neha.api.createTask({ title: 'Stays', projectId: kept.id, assigneeId: aarav.id, reviewerId: neha.id });
    const task = await approved('Goes');
    await neha.api.addComment(task.key, { text: 'Hello' });
    const confirm = { confirmName: project.name };
    for (const call of [neha.api.removeAllTasks, neha.api.deleteProject]) {
      expect((await failure(call(project.id, { confirmName: 'delivery tracker' }))).status).toBe(400);
    }
    for (const call of [aarav.api.removeAllTasks, aarav.api.deleteProject]) {
      expect((await failure(call(project.id, confirm))).status).toBe(403);
    }
    for (const call of [jia.api.removeAllTasks, jia.api.deleteProject]) {
      expect((await failure(call(project.id, confirm))).status).toBe(404);
    }
    expect(await neha.api.tasks({ projectId: project.id })).toHaveLength(1);

    expect(await neha.api.removeAllTasks(project.id, confirm)).toEqual({ removed: 1 });
    expect(await aarav.api.members(project.id)).toHaveLength(2);
    await newTask('Another');
    await neha.api.deleteProject(project.id, confirm);
    expect((await failure(neha.api.members(project.id))).status).toBe(404);
    expect(await count(tasks, eq(tasks.projectId, project.id))).toBe(0);
    expect(await neha.api.tasks({ projectId: kept.id })).toHaveLength(1);
  });

  test('activity comes in pages, for one person or everyone', async () => {
    await fresh();
    for (let n = 0; n < 20; n += 1) await newTask(`Task ${n}`);
    const first = await aarav.api.projectActivity(project.id);
    expect(first.entries).toHaveLength(30);
    expect(first.hasMore).toBe(true);
    expect(first.entries[0]).toMatchObject({ kind: 'assigned', taskTitle: 'Task 19' });
    const rest = await aarav.api.projectActivity(project.id, { before: first.entries.at(-1)!.id });
    expect(rest).toMatchObject({ hasMore: false });
    expect(new Set([...first.entries, ...rest.entries].map(({ id }) => id)).size).toBe(40);
    expect((await neha.api.projectActivity(project.id, { actorId: aarav.id })).entries).toEqual([]);
    expect((await failure(jia.api.projectActivity(project.id))).status).toBe(404);
  });
});
