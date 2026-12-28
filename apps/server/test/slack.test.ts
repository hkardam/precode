import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { botMention, createSection, personLink, type Section } from '@cadence/contracts';
import { eq, isNotNull, ne } from 'drizzle-orm';
import { boardInvites, boards, outbox, projectMembers, projects, slackChannels, tasks } from '../src/db/schema.ts';
import { deliverNext } from '../src/modules/notices/delivery.ts';
import { createSlack } from '../src/modules/slack/index.ts';
import { startFakeSlack } from './fake-slack.ts';
import { startTestApp } from './harness.ts';

let t: Awaited<ReturnType<typeof startTestApp>>;
let slack: ReturnType<typeof startFakeSlack>;
let bot: ReturnType<typeof createSlack>;
let project: Awaited<ReturnType<typeof t.addProject>>;
let neha: Awaited<ReturnType<typeof member>>;
let aarav: Awaited<ReturnType<typeof member>>;
const errors: unknown[] = [];
const webOrigin = 'https://cadence.example';

async function member(name: string) {
  const user = await t.addUser(name);
  slack.users.set(`U${name}`, { email: user.email });
  return { ...user, slackId: `U${name}` };
}

beforeAll(async () => {
  t = await startTestApp('slack');
  slack = startFakeSlack();
  neha = await member('Neha');
  aarav = await member('Aarav');
  project = await t.addProject({ maintainer: neha, developer: aarav });
  bot = createSlack({
    db: t.db,
    webOrigin,
    botToken: 'xoxb-test',
    appToken: 'xapp-test',
    apiUrl: slack.apiUrl,
    logError: (error) => errors.push(error),
  });
  await bot.start();
});
afterEach(async () => {
  await t.db.delete(outbox);
  slack.calls.length = 0;
  slack.failures.clear();
  expect(errors.splice(0)).toEqual([]);
});
afterAll(async () => {
  await bot.stop();
  slack.stop();
  await t.stop();
});

const text = (body: string): Section => ({ ...createSection('text'), title: 'Approach', body }) as Section;
const deliver = async () => {
  while (await deliverNext(t.db, [bot.messenger], (error) => errors.push(error)));
};
const buttons = (message: Record<string, any>): Record<string, any>[] =>
  message.blocks.filter((b: any) => b.type === 'actions').flatMap((b: any) => b.elements);
const button = (message: Record<string, any>, id: string) => buttons(message).find((b) => b.action_id === id);

async function submitted(title = 'Delivery OTP', body = 'Send a code.') {
  const task = await neha.api.createTask({
    title,
    projectId: project.id,
    assigneeId: aarav.id,
    reviewerId: neha.id,
  });
  const saved = await aarav.api.saveSolution(task.key, { version: task.version, sections: [text(body)] });
  await t.db.delete(outbox);
  return aarav.api.submit(task.key, { version: saved.version });
}

test('keeps one connection open instead of dropping it at the first check', async () => {
  const opened = () => slack.calls.filter((call) => call.method === 'apps.connections.open').length;
  const before = opened();
  // The library checks the connection every 1.7 seconds.
  await Bun.sleep(2000);
  expect(opened()).toBe(before);
});

describe('reviewing', () => {
  test('a submitted solution reaches the reviewer, who approves it from the message', async () => {
    await t.db.insert(slackChannels).values({ projectId: project.id, channelId: 'CPROJECT' });
    const task = await submitted('Approve <!channel> me');
    await deliver();

    const request = await slack.next('chat.postMessage');
    expect(request.channel).toBe('UNeha');
    expect(request.text).toContain('Aarav submitted a solution');
    expect(JSON.stringify(request)).toContain('Send a code.');
    expect(JSON.stringify(request)).not.toContain('<!channel>');
    expect(button(request, 'open')?.url).toBe(`${webOrigin}/tasks/${task.key}`);

    await slack.press('UNeha', 'approve', button(request, 'approve')!.value);
    const updated = await slack.next('reply');
    expect(updated).toMatchObject({ replace_original: true, text: 'You approved this solution.' });
    expect(buttons(updated).map((b) => b.action_id)).toEqual(['open']);
    expect((await neha.api.task(task.key)).approvedBy?.name).toBe('Neha');

    await deliver();
    expect((await slack.next('chat.postMessage')).channel).toBe('CPROJECT');
    expect(await slack.next('chat.postMessage')).toMatchObject({ channel: 'UAarav' });
    await t.db.delete(slackChannels);
  });

  test('approving an outdated message shows the new text instead', async () => {
    const task = await submitted();
    const old = JSON.stringify({ key: task.key, version: task.version });
    await aarav.api.withdraw(task.key);
    const saved = await aarav.api.saveSolution(task.key, { version: task.version, sections: [text('Now by email.')] });
    await aarav.api.submit(task.key, { version: saved.version });

    await slack.press('UNeha', 'approve', old);
    const card = await slack.next('reply');
    expect(card).toMatchObject({ replace_original: false, response_type: 'ephemeral' });
    expect(JSON.stringify(card)).toContain('Now by email.');
    expect((await neha.api.task(task.key)).status).toBe('submitted');

    await slack.press('UNeha', 'approve', button(card, 'approve')!.value);
    expect((await slack.next('reply')).text).toBe('You approved this solution.');
  });

  test('requesting changes asks why, and tells the author', async () => {
    const task = await submitted();
    await slack.press('UNeha', 'request_changes', JSON.stringify({ key: task.key, version: task.version }));
    const { view } = await slack.next('views.open');

    expect(await slack.submit('UNeha', view, { text: '   ' })).toMatchObject({ response_action: 'errors' });
    expect(await slack.submit('UNeha', view, { text: 'Cap the retries, @aarav' })).toEqual({});
    expect(await slack.next('reply')).toMatchObject({ replace_original: true, text: 'You requested changes.' });
    expect((await neha.api.task(task.key)).comments.at(-1)?.text).toBe('Cap the retries, @aarav');

    await deliver();
    const told = slack.calls.filter((call) => call.method === 'chat.postMessage');
    expect(told).toHaveLength(1);
    expect(told[0]?.body.channel).toBe('UAarav');
    expect(JSON.stringify(told[0]?.body)).toContain('> Cap the retries, @aarav');
  });

  test('only people who may review get the buttons, and pressing one anyway is refused', async () => {
    const task = await submitted();
    await slack.command('UAarav', `review ${task.key.toLowerCase()}`);
    expect(buttons(await slack.next('reply')).map((b) => b.action_id)).toEqual(['open']);
    await slack.press('UAarav', 'approve', JSON.stringify({ key: task.key, version: task.version }));
    expect((await slack.next('reply')).text).toContain('permission');
    expect((await neha.api.task(task.key)).status).toBe('submitted');
  });

  test('a solution too long to show in full cannot be approved from Slack', async () => {
    const task = await submitted('Long', 'x'.repeat(9500));
    await slack.command('UNeha', `approve ${task.key}`);
    const card = await slack.next('reply');
    expect(buttons(card).map((b) => b.action_id)).toEqual(['open']);
    expect(JSON.stringify(card)).toContain('too long for Slack');
  });
});

describe('commands', () => {
  test('list tasks for the person who asked, only to them', async () => {
    const task = await submitted('Listed');
    await slack.command('UNeha', 'tasks');
    const reply = await slack.next('reply');
    expect(reply.response_type).toBe('ephemeral');
    expect(JSON.stringify(reply)).toContain(`|${task.key}> *Listed*`);
    await slack.command('UNeha', 'what?');
    expect((await slack.next('reply')).text).toContain('/cadence ready');
    await slack.command('UNeha', 'review CAD-99999');
    expect((await slack.next('reply')).text).toBe('Task not found.');
  });

  test('refuse people without an account, from another workspace, or with an unconfirmed email', async () => {
    slack.users.set('UStranger', { email: 'stranger@example.test' });
    slack.users.set('UOther', { email: neha.email, team: 'T2' });
    slack.users.set('UUnconfirmed', { email: neha.email, confirmed: false });
    for (const user of ['UStranger', 'UOther', 'UUnconfirmed']) {
      await slack.command(user, 'tasks');
      expect((await slack.next('reply')).text).toContain('No Cadence account');
    }
    for (const user of ['UOther', 'UUnconfirmed']) slack.users.delete(user);
  });

  test('create a task from a dialog', async () => {
    await t.db.insert(slackChannels).values({ projectId: project.id, channelId: 'CNEW' });
    await slack.command('UNeha', 'new "Refund tracker"', 'CNEW');
    const { view } = await slack.next('views.open');
    const [assignee, reviewer] = [`assigneeId:${project.id}`, `reviewerId:${project.id}`];
    const input = (id: string) => view.blocks.find((b: any) => b.block_id === id).element;
    expect(input('title').initial_value).toBe('Refund tracker');
    expect(input('projectId').initial_option.value).toBe(project.id);
    expect(input(reviewer).options.map((o: any) => o.text.text)).toEqual(['Neha']);

    const answers = { title: 'Refund tracker', description: null, projectId: project.id, dueOn: null };
    const same = await slack.submit('UNeha', view, { ...answers, [assignee]: neha.id, [reviewer]: neha.id });
    expect(same?.errors[reviewer]).toContain('someone other than the assignee');
    await slack.submit('UNeha', view, { ...answers, [assignee]: aarav.id, [reviewer]: neha.id });
    expect((await slack.next('reply')).text).toBe('Created, and assigned to Aarav.');
    expect((await aarav.api.tasks({ search: 'Refund tracker' }))[0]?.creator.name).toBe('Neha');
    await t.db.delete(slackChannels);
  });

  test('offer only the people of the chosen project', async () => {
    const lina = await member('Lina');
    const other = await t.addProject({ maintainer: neha, reviewer: lina }, { name: 'Checkout SDK' });
    await t.addProject({ maintainer: lina }, { name: 'Not Neha’s' });
    await slack.command('UNeha', 'new Refunds');
    const { view } = await slack.next('views.open');
    const blockIds = (shown: any) => shown.blocks.map((b: any) => b.block_id);
    const options = (shown: any, id: string) =>
      shown.blocks.find((b: any) => b.block_id === id).element.options.map((o: any) => o.text.text);
    // Two projects, and this channel belongs to neither, so the person has to choose first.
    expect(blockIds(view)).toEqual(['title', 'description', 'projectId', 'dueOn']);
    expect(options(view, 'projectId')).toEqual(['Checkout SDK', 'Delivery Tracker']);
    const early = { title: 'Refunds', description: null, projectId: other.id, dueOn: null };
    expect((await slack.submit('UNeha', view, early))?.errors.projectId).toContain('Choose an assignee');

    await slack.choose('UNeha', view, 'projectId', other.id);
    const { view: next, hash } = await slack.next('views.update');
    expect(hash).toBe('H1');
    expect(options(next, `assigneeId:${other.id}`)).toEqual(['Lina', 'Neha']);
    expect(next.blocks[0].element.initial_value).toBeUndefined();

    // Someone else's project can't be chosen, even by sending its id.
    const outsider = { ...early, [`assigneeId:${other.id}`]: aarav.id, [`reviewerId:${other.id}`]: neha.id };
    expect((await slack.submit('UNeha', next, outsider))?.errors).toBeDefined();
    await t.db.delete(projects).where(ne(projects.id, project.id));
  });

  test('people outside a project can’t see its tasks or link it', async () => {
    const mira = await member('Mira');
    const task = await submitted('Private');
    await slack.command(mira.slackId, `review ${task.key}`);
    expect((await slack.next('reply')).text).toBe('Task not found.');
    await slack.press(mira.slackId, 'approve', JSON.stringify({ key: task.key, version: task.version }));
    expect((await slack.next('reply')).text).toBe('Task not found.');
    await slack.command(mira.slackId, 'link delivery tracker');
    expect((await slack.next('reply')).text).toContain('You have no project called');
    await slack.command(mira.slackId, 'ready');
    expect((await slack.next('reply')).text).toContain('No approved solutions');
  });

  test('link a project to a channel, once the bot can post there', async () => {
    await slack.command('UAarav', 'link delivery tracker');
    expect((await slack.next('reply')).text).toContain('Only maintainers of Delivery Tracker');
    await slack.command('UNeha', 'link nope');
    expect((await slack.next('reply')).text).toContain('Your projects: Delivery Tracker');
    slack.failures.set('chat.postMessage', () => 'not_in_channel');
    await slack.command('UNeha', 'link delivery tracker');
    expect((await slack.next('reply')).text).toContain('/invite @Cadence');
    expect(await t.db.select().from(slackChannels)).toEqual([]);

    slack.failures.clear();
    slack.calls.length = 0;
    await slack.command('UNeha', 'link delivery tracker');
    expect((await slack.next('chat.postMessage')).text).toContain('Delivery Tracker');
    await Bun.sleep(50);
    expect(await t.db.select().from(slackChannels)).toMatchObject([{ projectId: project.id, channelId: 'C1' }]);
    await slack.command('UAarav', 'unlink');
    expect((await slack.next('reply')).text).toContain('Only a project’s maintainers');
    await slack.command('UNeha', 'unlink');
    expect((await slack.next('reply')).text).toContain('Updates for Delivery Tracker');
  });
});

describe('a project where the bot is off', () => {
  test('stays out of every answer and dialog', async () => {
    const task = await submitted('Hidden from chat');
    await t.db.update(projects).set({ botMode: 'off' });
    try {
      await slack.command('UNeha', `review ${task.key}`);
      expect((await slack.next('reply')).text).toContain('turned off');
      await slack.press('UNeha', 'approve', JSON.stringify({ key: task.key, version: task.version }));
      expect((await slack.next('reply')).text).toContain('turned off');
      expect((await neha.api.task(task.key)).status).toBe('submitted');
      await slack.command('UNeha', 'tasks');
      expect((await slack.next('reply')).text).toBe('Nothing is waiting for you.');
      await slack.command('UNeha', 'new Something');
      expect((await slack.next('reply')).text).toContain('no project');
    } finally {
      await t.db.update(projects).set({ botMode: 'auto_remind' });
    }
  });
});

describe('whiteboard invitations', () => {
  test('arrive with a button that opens the board, unless they have left the project', async () => {
    const [board] = await t.db
      .insert(boards)
      .values({ projectId: project.id, name: 'Flow <!channel>', createdById: neha.id })
      .returning();
    const invite = async () => {
      const [row] = await t.db
        .insert(boardInvites)
        .values({ boardId: board!.id, userId: aarav.id, invitedById: neha.id })
        .returning();
      await t.db.insert(outbox).values({ boardInviteId: row!.id });
    };
    await invite();
    await deliver();
    const message = await slack.next('chat.postMessage');
    expect(message.channel).toBe('UAarav');
    expect(message.text).toContain('Neha invited you to a whiteboard.');
    expect(JSON.stringify(message)).not.toContain('<!channel>');
    expect(button(message, 'open')?.url).toBe(`${webOrigin}/boards/${board!.id}`);

    const isAarav = eq(projectMembers.userId, aarav.id);
    const [membership] = await t.db.delete(projectMembers).where(isAarav).returning();
    slack.calls.length = 0;
    await invite();
    await deliver();
    expect(slack.calls.filter((call) => call.method === 'chat.postMessage')).toEqual([]);
    expect(await t.db.select().from(outbox)).toEqual([]);
    await t.db.insert(projectMembers).values(membership!);
  });
});

describe('delivery', () => {
  test('sends the daily reminder to the linked channel', async () => {
    await neha.api.createTask({
      title: 'Late <!channel>',
      projectId: project.id,
      assigneeId: aarav.id,
      reviewerId: neha.id,
      dueOn: '2020-01-01',
    });
    await t.db.delete(outbox);
    await t.db.insert(slackChannels).values({ projectId: project.id, channelId: 'CPROJECT' }).onConflictDoNothing();
    await t.db.insert(outbox).values({ remindProjectId: project.id });
    await deliver();
    const message = await slack.next('chat.postMessage');
    expect(message.text).toBe('Today in Delivery Tracker');
    expect(JSON.stringify(message.blocks)).toContain('overdue');
    expect(JSON.stringify(message.blocks)).not.toContain('<!channel>');
    await t.db.delete(slackChannels);
  });

  const due = () => t.db.update(outbox).set({ availableAt: new Date() });

  test('tries again after a failure, without repeating what arrived', async () => {
    await t.db.insert(slackChannels).values({ projectId: project.id, channelId: 'CPROJECT' });
    const task = await submitted();
    await t.db.delete(outbox);
    await neha.api.approve(task.key, { version: task.version });

    slack.failures.set('chat.postMessage', (body) => (body.channel === 'UAarav' ? 'internal_error' : undefined));
    await deliver();
    expect(errors.splice(0)).toHaveLength(1);
    expect(await t.db.select().from(outbox)).toMatchObject([{ attempts: 1, sentTo: [`slack:project:${project.id}`] }]);

    slack.failures.clear();
    slack.calls.length = 0;
    await due();
    await deliver();
    expect(slack.calls.filter((c) => c.method === 'chat.postMessage').map((c) => c.body.channel)).toEqual(['UAarav']);
    expect(await t.db.select().from(outbox)).toEqual([]);
    await t.db.delete(slackChannels);
  });

  test('says nothing about a solution that was withdrawn, or an event from days ago', async () => {
    const task = await submitted();
    await aarav.api.withdraw(task.key);
    expect(await t.db.select().from(outbox)).toHaveLength(1);
    await deliver();

    await submitted();
    await t.db.update(outbox).set({ createdAt: new Date(Date.now() - 2 * 24 * 60 * 60_000) });
    await deliver();
    expect(slack.calls).toEqual([]);
    expect(await t.db.select().from(outbox)).toEqual([]);
  });

  test('gives up on a message that can never arrive', async () => {
    await submitted();
    slack.failures.set('chat.postMessage', () => 'user_disabled');
    await deliver();
    expect(String(errors.splice(0)[0])).toContain('user_disabled');
    expect(await t.db.select().from(outbox)).toEqual([]);
  });

  test('tells people who are mentioned, but not the writer', async () => {
    const task = await submitted();
    await t.db.delete(outbox);
    await aarav.api.addComment(task.key, { text: '@neha @aarav please look' });
    await deliver();
    expect((await slack.next('chat.postMessage')).channel).toBe('UNeha');
    expect(slack.calls.filter((c) => c.method === 'chat.postMessage')).toEqual([]);
  });

  test('tells people who are mentioned in a new task, but not twice', async () => {
    await t.db.delete(outbox);
    const reader = await member('Kiran');
    await t.db.insert(projectMembers).values({ projectId: project.id, userId: reader.id, role: 'guest' }).onConflictDoNothing();
    await neha.api.createTask({
      title: 'Cap retries',
      description: `Ask ${personLink(reader)} and ${personLink(aarav)} about **limits**.`,
      projectId: project.id,
      assigneeId: aarav.id,
      reviewerId: neha.id,
    });
    await deliver();
    const told = slack.calls.splice(0).filter((call) => call.method === 'chat.postMessage');
    expect(told.map((call) => call.body.channel).toSorted()).toEqual(['UAarav', 'UKiran']);
    expect(JSON.stringify(told)).toContain('Ask @Kiran and @Aarav about limits.');
  });

  test('tells people who are mentioned in questions and in every kind of reply', async () => {
    const reader = await member('Meera');
    await t.db.insert(projectMembers).values({ projectId: project.id, userId: reader.id, role: 'guest' });
    const task = await submitted();
    const hello = (from: string) => `${personLink(reader)} from **${from}** ${botMention}`;
    const asked = await neha.api.addNote(task.key, { sectionId: task.sections[0]!.id, kind: 'question', text: hello('question') });
    await aarav.api.replyToNote(asked.notes[0]!.id, { text: hello('note reply') });
    const commented = await aarav.api.addComment(task.key, { text: 'Nobody here' });
    await neha.api.replyToComment(commented.comments[0]!.id, { text: hello('comment reply') });
    await t.db.delete(outbox).where(isNotNull(outbox.activityId));
    await deliver();
    const told = slack.calls.splice(0).filter((call) => call.method === 'chat.postMessage');
    expect(told.map((call) => call.body.channel)).toEqual(['UMeera', 'UMeera', 'UMeera']);
    for (const from of ['question', 'note reply', 'comment reply']) {
      expect(JSON.stringify(told)).toContain(`> @Meera from ${from} @Cadence`);
    }
  });

  test('tells nobody who has left the project, or who never belonged to it', async () => {
    await member('Outsider');
    const task = await submitted();
    await t.db.delete(outbox);
    await neha.api.addComment(task.key, { text: '@outsider @aarav please look' });
    await neha.api.removeMember(project.id, aarav.id);
    await deliver();
    expect(slack.calls.filter((c) => c.method === 'chat.postMessage')).toEqual([]);
    expect(await t.db.select().from(outbox)).toEqual([]);
    await t.db.insert(projectMembers).values({ projectId: project.id, userId: aarav.id, role: 'developer' });
  });

  test('a change that is rolled back queues nothing', async () => {
    const before = await t.db.select().from(tasks);
    await neha.api
      .createTask({ title: 'No', projectId: project.id, assigneeId: neha.id, reviewerId: neha.id })
      .catch(() => {});
    expect(await t.db.select().from(tasks)).toHaveLength(before.length);
    expect(await t.db.select().from(outbox)).toEqual([]);
  });
});
