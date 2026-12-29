import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { personLink } from '@cadence/contracts';
import { failure, startTestApp } from './harness.ts';

let t: Awaited<ReturnType<typeof startTestApp>>;
let lead: Awaited<ReturnType<typeof t.addUser>>;
let dev: typeof lead;
let guest: typeof lead;
let project: Awaited<ReturnType<typeof t.addProject>>;

beforeAll(async () => {
  t = await startTestApp('tasks');
  lead = await t.addUser('Neha');
  dev = await t.addUser('Aarav');
  guest = await t.addUser('Sam');
  project = await t.addProject({ reviewer: lead, developer: dev, guest }, { tags: ['agent-ready', 'security'] });
});
afterAll(async () => {
  expect(t.errors).toEqual([]);
  await t.stop();
});

const newTask = (changes = {}) =>
  lead.api.createTask({
    title: 'Live map',
    description: 'Show the courier on a map.',
    projectId: project.id,
    assigneeId: dev.id,
    reviewerId: lead.id,
    dueOn: '2027-01-15',
    tags: ['agent-ready', 'agent-ready'],
    repos: ['delivery-web'],
    ...changes,
  });

describe('creating tasks', () => {
  test('creates an open task and logs who did it', async () => {
    const task = await newTask();
    expect(task).toMatchObject({
      status: 'open',
      dueOn: '2027-01-15',
      tags: [{ name: 'agent-ready' }],
      creator: { name: 'Neha' },
      assignee: { name: 'Aarav' },
      nextStep: null,
    });
    expect(task.key).toMatch(/^CAD-\d+$/);
    expect(task.activity.map((a) => [a.kind, a.detail])).toEqual([
      ['created', null],
      ['assigned', 'Aarav'],
    ]);
    expect((await dev.api.task(task.key)).nextStep).toBe('write');
  });

  test('rejects assignments that would break the review', async () => {
    const attempts = [
      { reviewerId: dev.id },
      { assigneeId: lead.id, reviewerId: lead.id },
      { assigneeId: guest.id },
      { reviewerId: guest.id },
      { assigneeId: crypto.randomUUID() },
      { repos: ['someone-elses-repo'] },
      { tags: ['made-up'] },
      { title: '   ' },
      { dueOn: '2027-02-31' },
    ];
    for (const changes of attempts) expect((await failure(newTask(changes))).status).toBe(400);
  });

  test('only happens inside a project the creator belongs to', async () => {
    expect((await failure(newTask({ projectId: crypto.randomUUID() }))).status).toBe(404);
  });

  test('guests can read and comment, but not create or edit', async () => {
    const task = await newTask();
    const seen = await guest.api.addComment(task.key, { text: 'Looks good to the client.' });
    expect(seen.comments).toHaveLength(1);
    expect((await failure(guest.api.updateTask(task.key, { title: 'Mine now' }))).status).toBe(403);
    const create = guest.api.createTask({
      title: 'x',
      projectId: project.id,
      assigneeId: dev.id,
      reviewerId: lead.id,
    });
    expect((await failure(create)).status).toBe(403);
  });
});

describe('editing tasks', () => {
  test('changes only what was sent, and logs it', async () => {
    const task = await newTask();
    const edited = await lead.api.updateTask(task.key, { title: 'Live courier map', dueOn: null });
    expect(edited).toMatchObject({ title: 'Live courier map', dueOn: null, description: 'Show the courier on a map.' });
    expect(edited.activity.at(-1)).toMatchObject({ kind: 'details_changed', detail: 'title, due date' });
  });

  test('an empty or unchanged edit is not logged', async () => {
    const task = await newTask();
    await lead.api.updateTask(task.key, {});
    const same = await lead.api.updateTask(task.key, { title: task.title });
    expect(same.activity).toHaveLength(task.activity.length);
  });

  test('cannot make the assignee their own reviewer', async () => {
    const task = await newTask();
    expect((await failure(lead.api.updateTask(task.key, { assigneeId: lead.id }))).status).toBe(400);
  });
});

describe('replies', () => {
  test('belong to their comment, and answering a reply continues the same thread', async () => {
    const task = await newTask();
    const [comment] = (await dev.api.addComment(task.key, { text: 'Which map?' })).comments;
    const [first] = (await guest.api.replyToComment(comment!.id, { text: 'Any' })).comments[0]!.replies;
    const { comments } = await lead.api.replyToComment(first!.id, { text: 'The free one' });
    expect(comments).toHaveLength(1);
    expect(comments[0]?.replies.map((reply) => [reply.author.name, reply.text])).toEqual([
      ['Sam', 'Any'],
      ['Neha', 'The free one'],
    ]);
    expect((await failure(dev.api.resolveChangeRequest(comment!.id))).status).toBe(400);
  });

  test('need access to the project', async () => {
    const outsider = await t.addUser('Olga');
    const task = await newTask();
    const [comment] = (await dev.api.addComment(task.key, { text: 'Hi' })).comments;
    expect((await failure(outsider.api.replyToComment(comment!.id, { text: 'Hi' }))).status).toBe(404);
  });
});

describe('finding tasks', () => {
  test('searches descriptions as they read, not as they are stored', async () => {
    const description = `Rename snake\\_total in Array&lt;string&gt;, ask ${personLink({ id: dev.id, name: 'Zed' })}`;
    const task = await newTask({ description });
    const keys = async (search: string) => (await lead.api.tasks({ search })).map((x) => x.key);
    expect(await keys('snake_total')).toEqual([task.key]);
    expect(await keys('array<string>')).toEqual([task.key]);
    expect(await keys('@zed')).toEqual([task.key]);
    expect(await keys('(user:')).toEqual([]);
  });

  test('filters by person, project and text, treating % and _ as plain characters', async () => {
    const other = await t.addProject({ reviewer: lead, developer: dev }, { name: 'Checkout SDK', repos: [] });
    const refund = await newTask({ title: 'Refund 100% of failed_orders', projectId: other.id, repos: [], tags: [] });

    const keys = async (filter: Parameters<typeof lead.api.tasks>[0], who = lead) =>
      (await who.api.tasks(filter)).map((x) => x.key);
    expect(await keys({ projectId: other.id })).toEqual([refund.key]);
    expect(await keys({ search: '100%' })).toEqual([refund.key]);
    expect(await keys({ search: 'd_o' })).toEqual([refund.key]);
    expect(await keys({ search: refund.key.toLowerCase() })).toContain(refund.key);
    expect(await keys({ people: 'assigned' })).toEqual([]);
    expect(await keys({ people: 'assigned' }, dev)).toContain(refund.key);
  });

  test('unknown and malformed keys are not found', async () => {
    for (const key of ['CAD-999999', 'CAD-99999999999999', 'nope', "CAD-1' or 1=1"]) {
      expect((await failure(lead.api.task(key))).status).toBe(404);
    }
  });
});
