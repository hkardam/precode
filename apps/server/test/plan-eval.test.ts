import { afterAll, afterEach, beforeAll, expect, test } from 'bun:test';
import type { AgentState, Section } from '@cadence/contracts';
import { eq } from 'drizzle-orm';
import { agentRuns, projects } from '../src/db/schema.ts';
import { gatherKnowledge } from '../src/modules/agents/knowledge.ts';
import { LlmError, type Llm, type LlmRequest } from '../src/modules/assistant/llm.ts';
import { createAgentRunner } from '../src/modules/agents/runner.ts';
import { failure, startTestApp } from './harness.ts';

type App = Awaited<ReturnType<typeof startTestApp>>;
type Person = Awaited<ReturnType<App['addUser']>>;
let t: App;
let lead: Person;
let dev: Person;
let guest: Person;
let outsider: Person;
let projectId: string;
let asked: LlmRequest[] = [];
let answer: Llm['answer'];

const llm: Llm = {
  provider: 'gemini',
  model: 'test-model',
  answer: (request) => {
    asked.push(request);
    return answer(request);
  },
};
const says = (...parts: string[]) => {
  answer = async function* () {
    yield* parts;
  };
};
const plan = (body: string): Section[] => [{ id: 'a', title: 'Approach', type: 'text', body }];

beforeAll(async () => {
  t = await startTestApp('plan_eval', undefined, { llm });
  [lead, dev, guest, outsider] = [
    await t.addUser('Neha'),
    await t.addUser('Dev'),
    await t.addUser('Gus'),
    await t.addUser('Olga'),
  ];
  ({ id: projectId } = await t.addProject({ maintainer: lead, developer: dev, guest }));
  await lead.api.updateProjectPrompts(projectId, { personality: 'Be a pirate', replies: 'Three bullets', protocol: 'No dates' });
  await lead.api.createRule(projectId, { kind: 'rule', name: 'api', content: 'Validate input', repos: ['delivery-api'] });
  await lead.api.createRule(projectId, { kind: 'rule', name: 'web', content: 'Use hooks', repos: ['delivery-web'] });
  const folder = await lead.api.createFolder(projectId, { name: 'specs' });
  await lead.api.createDocument(projectId, { name: 'otp.md', folderId: folder.id, content: 'Codes expire in 5 minutes' });
});
afterEach(() => {
  expect(t.errors.splice(0)).toEqual([]);
  asked = [];
});
afterAll(() => t.stop());

async function draft() {
  const { key } = await lead.api.createTask({
    title: 'OTP check', projectId, assigneeId: dev.id, reviewerId: lead.id, repos: ['delivery-api'],
  });
  await dev.api.saveSolution(key, { version: 0, sections: plan('Codes never expire') });
  return key;
}
async function inReview() {
  const key = await draft();
  await dev.api.submit(key, { version: 1 });
  return key;
}
async function finished(key: string): Promise<AgentState> {
  while (true) {
    const state = await dev.api.planEval(key);
    if (!state.running) return state;
    await Bun.sleep(5);
  }
}

test('compares the plan with the rules in scope and the documents, in the project’s own style', async () => {
  says('Expiry ', 'is missing\0');
  const key = await inReview();
  expect(await dev.api.planEval(key)).toEqual({ isAvailable: true, running: null, problem: null, report: null });

  const started = await lead.api.startPlanEval(key, { version: 1 });
  expect(started.isAvailable).toBe(true);
  expect(await finished(key)).toMatchObject({
    problem: null,
    report: {
      text: 'Expiry is missing',
      startedBy: { name: 'Neha' },
      taskVersion: 1,
      sources: [
        { kind: 'rule', name: 'api.md', isPartial: false },
        { kind: 'document', name: 'specs/otp.md', isPartial: false },
      ],
    },
  });
  expect(asked).toHaveLength(1);
  const [{ system, messages }] = asked as [LlmRequest];
  for (const wish of ['Be a pirate', 'Three bullets', 'No dates']) expect(system).toContain(wish);
  for (const text of ['Codes never expire', 'Validate input', 'Codes expire in 5 minutes']) {
    expect(messages[0]!.text).toContain(text);
  }
  expect(messages[0]!.text).not.toContain('Use hooks');
  expect((await guest.api.planEval(key)).report?.text).toBe('Expiry is missing');
  expect((await failure(outsider.api.planEval(key))).status).toBe(404);
});

test('only runs in review, on the version on screen, for people who work in the project', async () => {
  says('Fine');
  const key = await draft();
  expect((await dev.api.task(key)).can.evaluate).toBe(false);
  expect((await failure(dev.api.startPlanEval(key, { version: 1 }))).code).toBe('wrong_status');
  await dev.api.submit(key, { version: 1 });
  expect((await dev.api.task(key)).can.evaluate).toBe(true);
  expect((await failure(dev.api.startPlanEval(key, { version: 0 }))).code).toBe('stale_version');
  expect((await failure(guest.api.startPlanEval(key, { version: 1 }))).status).toBe(403);
  expect((await failure(outsider.api.startPlanEval(key, { version: 1 }))).status).toBe(404);

  await t.db.update(projects).set({ isCadenceOn: false }).where(eq(projects.id, projectId));
  expect((await failure(dev.api.startPlanEval(key, { version: 1 }))).code).toBe('cadence_off');
  await t.db.update(projects).set({ isCadenceOn: true }).where(eq(projects.id, projectId));
  expect(asked).toEqual([]);
});

test('runs once at a time, and a failure keeps the earlier report', async () => {
  says('First');
  const key = await inReview();
  await dev.api.startPlanEval(key, { version: 1 });
  await finished(key);

  const gate = Promise.withResolvers<void>();
  answer = async function* () {
    await gate.promise;
    yield 'Hal';
    throw new LlmError('model_busy', 'The model is busy.', '429 quota');
  };
  await dev.api.startPlanEval(key, { version: 1 });
  expect((await failure(lead.api.startPlanEval(key, { version: 1 }))).code).toBe('already_running');
  expect((await lead.api.planEval(key)).running?.startedBy.name).toBe('Dev');
  gate.resolve();
  expect(await finished(key)).toMatchObject({ problem: 'The model is busy.', report: { text: 'First' } });
  expect(t.errors.splice(0)).toMatchObject([{ cause: '429 quota' }]);

  says('Second');
  await dev.api.startPlanEval(key, { version: 1 });
  expect(await finished(key)).toMatchObject({ problem: null, report: { text: 'Second' } });
});

test('stopping the server, or a crash, closes what was running', async () => {
  answer = async function* ({ signal }) {
    while (!signal.aborted) await Bun.sleep(5);
    signal.throwIfAborted();
  };
  const key = await inReview();
  const runner = createAgentRunner({ db: t.db, llm, logError: (error) => void t.errors.push(error) });
  const subject = { actor: dev, taskNumber: Number(key.split('-')[1]), taskVersion: 1 };
  const slow = {
    name: 'plan_eval' as const,
    firstStep: 'Waiting',
    run: async (_: null, { ask }: { ask: (question: { system: string; text: string }) => Promise<string> }) => ({
      report: await ask({ system: '', text: '' }),
      sources: [],
    }),
  };
  await runner.start(slow, null, subject);
  await runner.stop();
  expect((await dev.api.planEval(key)).problem).toContain('restarted');

  await t.db.insert(agentRuns).values({ agent: 'plan_eval', step: 'x', taskNumber: subject.taskNumber, taskVersion: 1, startedById: dev.id });
  expect((await dev.api.planEval(key)).running).not.toBeNull();
  await runner.recover();
  expect(await dev.api.planEval(key)).toMatchObject({ running: null, problem: expect.stringContaining('restarted') });
});

test('lets the model choose when not everything fits', async () => {
  const { id } = await t.addProject({ maintainer: lead }, { name: 'Big' });
  await lead.api.createRule(id, { kind: 'rule', name: 'always', content: 'r'.repeat(10) });
  for (const name of ['a.md', 'b.md', 'c.md']) await lead.api.createDocument(id, { name, content: name[0]!.repeat(50) });
  const gather = async (reply: string, total: number) => {
    const questions: string[] = [];
    const tools = {
      db: t.db,
      step: async () => undefined,
      ask: async ({ text }: { text: string }) => (questions.push(text), reply),
    };
    const { sources, text } = await gatherKnowledge(tools, { projectId: id, repos: [], work: 'OTP' }, { total, perFile: 40, listed: 10 });
    return { questions, text, names: sources.map(({ name, isPartial }) => (isPartial ? `${name}…` : name)) };
  };
  expect(await gather('', 130)).toMatchObject({ questions: [], names: ['always.md', 'a.md…', 'b.md…', 'c.md…'] });
  const chosen = await gather('Sure: [3, 9, 1]', 60);
  expect(chosen.questions[0]).toContain('3. document: c.md');
  expect(chosen.names).toEqual(['always.md', 'c.md…', 'a.md…']);
  expect(chosen.text).toContain(': 1 other files');
  expect((await gather('[]', 60)).names).toEqual(['always.md']);
  expect((await gather('No idea', 60)).names).toEqual(['always.md', 'a.md…', 'b.md…']);
});
