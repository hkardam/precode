import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { createSection, type Section } from '@cadence/contracts';
import { failure, startTestApp } from './harness.ts';

let t: Awaited<ReturnType<typeof startTestApp>>;
let lead: Awaited<ReturnType<typeof t.addUser>>;
let otherLead: typeof lead;
let dev: typeof lead;
let project: Awaited<ReturnType<typeof t.addProject>>;

beforeAll(async () => {
  t = await startTestApp('solutions');
  lead = await t.addUser('Neha');
  otherLead = await t.addUser('Lina');
  dev = await t.addUser('Aarav');
  project = await t.addProject({ reviewer: [lead, otherLead], developer: dev });
});
afterAll(async () => {
  expect(t.errors).toEqual([]);
  await t.stop();
});

const text = (body: string): Section => ({ id: 'approach', title: 'Approach', type: 'text', body });

async function newTask(assigneeId = dev.id, reviewerId = lead.id) {
  const task = await otherLead.api.createTask({ title: 'Delivery OTP check', projectId: project.id, assigneeId, reviewerId });
  return task.key;
}
async function submitted(body = 'Send a code on arrival.') {
  const key = await newTask();
  const saved = await dev.api.saveSolution(key, { version: 0, sections: [text(body)] });
  return dev.api.submit(key, { version: saved.version });
}

describe('change requests', () => {
  test('stay open after submitting again, until someone involved resolves them', async () => {
    const { key } = await submitted();
    let task = await lead.api.requestChanges(key, { version: 1, text: 'Add an expiry.' });
    const [request] = task.comments;
    expect(request?.can.resolve).toBe(true);
    expect((await otherLead.api.task(key)).comments[0]?.can.resolve).toBe(false);

    await dev.api.submit(key, { version: 1 });
    expect((await dev.api.task(key)).comments[0]?.resolvedAt).toBeNull();
    expect((await failure(otherLead.api.resolveChangeRequest(request!.id))).status).toBe(403);
    task = await dev.api.resolveChangeRequest(request!.id);
    expect(task.comments[0]?.resolvedAt).not.toBeNull();
    expect(task.activity.at(-1)?.kind).toBe('request_resolved');
    expect((await failure(lead.api.resolveChangeRequest(request!.id))).code).toBe('request_closed');
  });

  test('are settled by approving', async () => {
    const { key } = await submitted();
    await lead.api.requestChanges(key, { version: 1, text: 'Add an expiry.' });
    await dev.api.submit(key, { version: 1 });
    expect((await lead.api.approve(key, { version: 1 })).comments[0]?.resolvedAt).not.toBeNull();
  });
});

describe('from open to done', () => {
  test('write, submit, change, resubmit, approve, build, finish', async () => {
    const key = await newTask();
    let task = await dev.api.saveSolution(key, { version: 0, sections: [text('First try')] });
    expect(task).toMatchObject({ status: 'draft', version: 1 });

    task = await dev.api.submit(key, { version: 1 });
    expect(task).toMatchObject({ status: 'submitted', nextStep: null });
    expect((await lead.api.dashboard()).toReview.map((x) => x.key)).toContain(key);

    task = await lead.api.requestChanges(key, { version: 1, text: 'Add an expiry.' });
    expect(task.status).toBe('changes');
    expect(task.comments.at(-1)).toMatchObject({
      kind: 'change_request',
      text: 'Add an expiry.',
      author: { name: 'Neha' },
      resolvedAt: null,
    });

    task = await dev.api.saveSolution(key, { version: 1, sections: [text('Expires in 10 minutes')] });
    expect(task.status).toBe('changes');
    await dev.api.submit(key, { version: 2 });
    task = await lead.api.approve(key, { version: 2 });
    expect(task).toMatchObject({ status: 'approved', approvedBy: { name: 'Neha' } });

    task = await dev.api.start(key);
    expect(task).toMatchObject({ status: 'in_progress', branch: `${key.toLowerCase()}-delivery-otp-check` });
    task = await dev.api.finish(key);
    expect(task.status).toBe('done');
    expect(task.activity.map((a) => a.kind)).toEqual([
      'created',
      'assigned',
      'solution_started',
      'submitted',
      'changes_requested',
      'submitted',
      'approved',
      'started',
      'done',
    ]);
  });

  test('withdrawing and revoking go back one step', async () => {
    const { key } = await submitted();
    expect((await dev.api.withdraw(key)).status).toBe('draft');
    await dev.api.submit(key, { version: 1 });
    await lead.api.approve(key, { version: 1 });
    expect(await lead.api.revoke(key)).toMatchObject({ status: 'submitted', approvedBy: null, approvedAt: null });
  });

  test('an empty solution cannot be submitted', async () => {
    const key = await newTask();
    expect((await failure(dev.api.submit(key, { version: 0 }))).status).toBe(400);
    await dev.api.saveSolution(key, { version: 0, sections: [createSection('checklist'), text('   ')] });
    expect((await failure(dev.api.submit(key, { version: 1 }))).status).toBe(400);
  });
});

describe('protecting the approval', () => {
  test('approving fails if the solution changed after the reviewer opened it', async () => {
    const seen = await submitted('Safe version');
    await dev.api.withdraw(seen.key);
    await dev.api.saveSolution(seen.key, { version: seen.version, sections: [text('Something else')] });
    await dev.api.submit(seen.key, { version: seen.version + 1 });

    expect(await failure(lead.api.approve(seen.key, { version: seen.version }))).toMatchObject({
      status: 409,
      code: 'stale_version',
    });
    expect((await lead.api.task(seen.key)).status).toBe('submitted');
  });

  test('a lead cannot approve their own work by reassigning it', async () => {
    const task = await otherLead.api.createTask({
      title: 'Own work',
      projectId: project.id,
      assigneeId: lead.id,
      reviewerId: otherLead.id,
    });
    await lead.api.saveSolution(task.key, { version: 0, sections: [text('Mine')] });
    await lead.api.submit(task.key, { version: 1 });
    await lead.api.updateTask(task.key, { assigneeId: dev.id, reviewerId: lead.id });
    expect((await failure(lead.api.approve(task.key, { version: 1 }))).status).toBe(403);
  });

  test('a submitted solution cannot be edited, and only reviewers approve', async () => {
    const task = await submitted();
    const edit = dev.api.saveSolution(task.key, { version: 1, sections: [text('Sneaky')] });
    expect(await failure(edit)).toMatchObject({ status: 409, code: 'wrong_status' });
    expect((await failure(dev.api.approve(task.key, { version: 1 }))).status).toBe(403);
  });

  test('two decisions at the same moment: exactly one wins', async () => {
    for (let round = 0; round < 5; round++) {
      const { key } = await submitted();
      const results = await Promise.allSettled([
        lead.api.approve(key, { version: 1 }),
        otherLead.api.requestChanges(key, { version: 1, text: 'Wait' }),
      ]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const { status, activity } = await lead.api.task(key);
      expect(['approved', 'changes']).toContain(status);
      expect(activity.filter((a) => ['approved', 'changes_requested'].includes(a.kind))).toHaveLength(1);
    }
  });

  test('saving from an old tab does not overwrite newer text', async () => {
    const key = await newTask();
    await dev.api.saveSolution(key, { version: 0, sections: [text('Newer')] });
    const old = dev.api.saveSolution(key, { version: 0, sections: [text('Older')] });
    expect(await failure(old)).toMatchObject({ status: 409, code: 'stale_version' });
    expect((await dev.api.task(key)).sections).toEqual([text('Newer')]);
  });
});

describe('review notes', () => {
  test('a suggestion can be discussed, applied once, and keeps the text it replaced', async () => {
    const { key } = await submitted('Send at dispatch');
    let task = await lead.api.addNote(key, {
      sectionId: 'approach',
      kind: 'suggestion',
      text: 'Too early.',
      proposed: 'Send on arrival',
    });
    const note = task.notes[0]!;
    expect(note).toMatchObject({ before: 'Send at dispatch', resolved: null });

    await dev.api.replyToNote(note.id, { text: 'Agreed' });
    expect((await failure(dev.api.applyNote(note.id, { version: 1 }))).code).toBe('wrong_status');

    await lead.api.requestChanges(key, { version: 1, text: 'See the note.' });
    task = await dev.api.applyNote(note.id, { version: 1 });
    expect(task).toMatchObject({ version: 2, status: 'changes' });
    expect(task.sections).toEqual([text('Send on arrival')]);
    expect(task.notes[0]).toMatchObject({ resolved: 'applied', before: 'Send at dispatch', can: { apply: false } });
    expect(task.notes[0]!.replies[0]).toMatchObject({ text: 'Agreed', author: { name: 'Aarav' } });
    expect((await failure(dev.api.applyNote(note.id, { version: 2 }))).code).toBe('note_closed');
  });

  test('questions are resolved by the assignee or the person who asked', async () => {
    const { key } = await submitted();
    const task = await lead.api.addNote(key, { sectionId: 'approach', kind: 'question', text: 'Why?' });
    const id = task.notes[0]!.id;
    expect((await failure(otherLead.api.resolveNote(id))).status).toBe(403);
    expect((await dev.api.resolveNote(id)).notes[0]!.resolved).toBe('resolved');
  });

  test('a note survives when its section is deleted, but can no longer be applied', async () => {
    const { key } = await submitted('Old');
    await lead.api.addNote(key, { sectionId: 'approach', kind: 'suggestion', text: 'Change', proposed: 'New' });
    await lead.api.requestChanges(key, { version: 1, text: 'See note' });
    const other: Section = { ...text('Rewritten'), id: 'other', title: 'Rewrite' };
    const task = await dev.api.saveSolution(key, { version: 1, sections: [other] });
    expect(task.notes[0]).toMatchObject({ sectionTitle: 'Approach', can: { apply: false, resolve: true } });
    expect((await failure(dev.api.applyNote(task.notes[0]!.id, { version: 2 }))).code).toBe('section_gone');
  });

  test('authors cannot add notes, and suggestions need replacement text', async () => {
    const { key } = await submitted();
    const own = dev.api.addNote(key, { sectionId: 'approach', kind: 'question', text: 'Hm' });
    expect((await failure(own)).status).toBe(403);
    const empty = lead.api.addNote(key, { sectionId: 'approach', kind: 'suggestion', text: 'Hm' });
    expect((await failure(empty)).status).toBe(400);
    expect((await failure(lead.api.resolveNote('not-an-id'))).status).toBe(404);
  });
});

describe('rhythm', () => {
  const taskWith = async (rhythm?: 'free' | 'plan' | 'review', projectId = project.id) =>
    otherLead.api.createTask({ title: 'Fix', projectId, assigneeId: dev.id, reviewerId: lead.id, ...(rhythm && { rhythm }) });
  const check = async (taskKey: string) => (await dev.api.check({ taskKey, repo: null })).outcome;

  test('free work starts without a solution', async () => {
    const { key } = await taskWith('free');
    expect(await check(key)).toBe('passed');
    expect(await dev.api.start(key)).toMatchObject({ status: 'in_progress', approvedBy: null });
  });

  test('planned work starts once a solution is submitted, but not after changes are requested', async () => {
    const { key } = await taskWith('plan');
    expect((await failure(dev.api.start(key))).code).toBe('wrong_status');
    expect(await check(key)).toBe('failed');
    await dev.api.saveSolution(key, { version: 0, sections: [text('Plan')] });
    await dev.api.submit(key, { version: 1 });
    expect(await check(key)).toBe('passed');
    await lead.api.requestChanges(key, { version: 1, text: 'Not like this.' });
    expect((await failure(dev.api.start(key))).code).toBe('wrong_status');
    await dev.api.submit(key, { version: 1 });
    expect((await dev.api.start(key)).status).toBe('in_progress');
  });

  test('is review unless chosen, and only the creator or a maintainer can lower it', async () => {
    const { key, rhythm } = await taskWith();
    expect(rhythm).toBe('review');
    expect((await failure(dev.api.updateTask(key, { rhythm: 'free' }))).status).toBe(403);
    const changed = await otherLead.api.updateTask(key, { rhythm: 'free' });
    expect(changed.activity.at(-1)).toMatchObject({ kind: 'details_changed', detail: 'rhythm to Free' });
    await dev.api.start(key);
    expect((await failure(otherLead.api.updateTask(key, { rhythm: 'review' }))).code).toBe('wrong_status');
  });

  test('has no effect while Cadence is off', async () => {
    const boss = await t.addUser('Bo');
    const { id } = await t.addProject({ maintainer: [boss, otherLead], reviewer: lead, developer: dev }, { name: 'Off' });
    const { key } = await taskWith('free', id);
    await boss.api.updateProject(id, { isCadenceOn: false });
    expect((await dev.api.task(key)).rhythm).toBeNull();
    expect((await failure(dev.api.start(key))).code).toBe('wrong_status');
    expect(await check(key)).toBe('failed');
    expect((await failure(taskWith('free', id))).status).toBe(400);
    expect((await taskWith(undefined, id)).rhythm).toBeNull();
  });
});

describe('moving on the board', () => {
  const free = async () => {
    const key = await newTask();
    await otherLead.api.updateTask(key, { rhythm: 'free' });
    return key;
  };

  test('a free task goes anywhere, and leaves the same traces as the buttons', async () => {
    const key = await free();
    const before = (await dev.api.task(key)).activity.length;
    const branch = `${key.toLowerCase()}-delivery-otp-check`;
    expect((await dev.api.moveTask(key, { to: 'submitted' })).status).toBe('submitted');
    expect(await dev.api.moveTask(key, { to: 'in_progress' })).toMatchObject({ status: 'in_progress', branch, approvedBy: null });
    await dev.api.moveTask(key, { to: 'done' });
    const { activity, status } = await dev.api.moveTask(key, { to: 'open' });
    expect(status).toBe('open');
    expect(activity.slice(before).map(({ kind, detail }) => [kind, detail])).toEqual([
      ['submitted', null],
      ['started', branch],
      ['done', null],
      ['details_changed', 'status to “Open”'],
    ]);
  });

  test('with the review rhythm, only an approval opens the way past the review', async () => {
    const { key } = await submitted();
    const blocked = async (to: 'approved' | 'in_progress' | 'done', who = dev) =>
      expect((await failure(who.api.moveTask(key, { to }))).code).toBe('move_blocked');
    for (const to of ['approved', 'in_progress', 'done'] as const) {
      await blocked(to);
      await blocked(to, lead);
    }
    // Going around the review doesn't help either.
    await dev.api.moveTask(key, { to: 'open' });
    await blocked('done');
    await dev.api.moveTask(key, { to: 'submitted' });
    await lead.api.approve(key, { version: 1 });
    await dev.api.moveTask(key, { to: 'in_progress' });
    expect(await dev.api.moveTask(key, { to: 'approved' })).toMatchObject({ approvedBy: { name: 'Neha' } });
    // Once the solution can change again, the approval is gone.
    expect(await dev.api.moveTask(key, { to: 'draft' })).toMatchObject({ status: 'draft', approvedBy: null, approvedAt: null });
    await blocked('approved');
  });

  test('changes that were requested stay requested in the same column', async () => {
    const { key, version } = await submitted();
    await lead.api.requestChanges(key, { version, text: 'Add a timeout.' });
    expect((await dev.api.moveTask(key, { to: 'draft' })).status).toBe('changes');
  });

  test('dragging to ready is no approval under a stricter rhythm', async () => {
    const key = await free();
    await dev.api.moveTask(key, { to: 'approved' });
    await otherLead.api.updateTask(key, { rhythm: 'review' });
    expect((await failure(dev.api.start(key))).status).toBe(409);
    expect((await dev.api.check({ taskKey: key, repo: null })).outcome).toBe('failed');
  });
});
