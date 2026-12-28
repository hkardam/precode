import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import type { AnswerEvent } from '@cadence/contracts';
import { sql } from 'drizzle-orm';
import { LlmError, type Llm, type LlmRequest } from '../src/modules/assistant/llm.ts';
import { recent } from '../src/modules/assistant/service.ts';
import { failure, startTestApp } from './harness.ts';

type App = Awaited<ReturnType<typeof startTestApp>>;
type Person = Awaited<ReturnType<App['addUser']>>;
let t: App;
let neha: Person;
let dev: Person;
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

beforeAll(async () => {
  t = await startTestApp('assistant', undefined, { llm });
  [neha, dev] = [await t.addUser('Neha'), await t.addUser('Dev')];
});
afterEach(async () => {
  expect(t.errors.splice(0)).toEqual([]);
  asked = [];
  await t.db.execute(sql`truncate projects, conversations cascade`);
});
afterAll(() => t.stop());

const says = (...parts: string[]) => {
  answer = async function* () {
    yield* parts;
  };
};

async function ask(who: Person, text: string, conversationId: string | null = null) {
  const events: AnswerEvent[] = [];
  await who.api.askAssistant({ conversationId, text }, (event) => events.push(event));
  const [start] = events;
  if (start?.type !== 'start') throw new Error('The answer did not start');
  return { ...start.conversation, events };
}

describe('the assistant', () => {
  test('answers piece by piece and remembers the conversation', async () => {
    says('Hel', 'lo\0');
    const { id, title, events } = await ask(neha, '  First line\nmore ');
    expect(title).toBe('First line');
    expect(events.map(({ type }) => type)).toEqual(['start', 'text', 'text', 'end']);

    says('Fine');
    await ask(neha, 'And?', id);
    const messages = [
      { role: 'user' as const, text: 'First line\nmore' },
      { role: 'assistant' as const, text: 'Hello' },
      { role: 'user' as const, text: 'And?' },
    ];
    expect(asked[1]!.messages).toEqual(messages);
    expect((await neha.api.conversation(id)).messages).toEqual([...messages, { role: 'assistant', text: 'Fine' }]);
    expect(await neha.api.assistant()).toMatchObject({
      model: { provider: 'gemini', name: 'test-model' },
      conversations: [{ id, title: 'First line' }],
    });
  });

  test('keeps conversations to their owner', async () => {
    says('Hello');
    const { id } = await ask(neha, 'Secret');
    expect((await dev.api.assistant()).conversations).toEqual([]);
    expect((await failure(dev.api.conversation(id))).status).toBe(404);
    expect((await failure(ask(dev, 'Hi', id))).status).toBe(404);
    expect((await failure(dev.api.deleteConversation(id))).status).toBe(404);
    await neha.api.deleteConversation(id);
    expect((await failure(neha.api.conversation(id))).status).toBe(404);
  });

  test('saves nothing when the model fails, and logs why', async () => {
    answer = async function* () {
      yield 'Hal';
      throw new LlmError('model_busy', 'The model is busy.', '429 quota');
    };
    expect(await failure(ask(neha, 'Hi'))).toMatchObject({ code: 'model_busy', message: 'The model is busy.' });
    expect(t.errors.splice(0)).toMatchObject([{ cause: '429 quota' }]);
    expect((await neha.api.assistant()).conversations).toEqual([]);
  });

  test('keeps what was read when someone stops it', async () => {
    let isStopped = false;
    answer = async function* ({ signal }) {
      yield 'Partly';
      // Like fetch, this also notices a signal that was given earlier.
      while (!signal.aborted) await Bun.sleep(5);
      isStopped = true;
      signal.throwIfAborted();
    };
    const response = await t.app.request('/api/assistant/messages', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: neha.cookie() },
      body: JSON.stringify({ text: 'Hi' }),
    });
    const reader = response.body!.getReader();
    await reader.read();
    await reader.read();
    await reader.cancel();
    await Bun.sleep(100);
    expect(isStopped).toBe(true);
    const [saved] = (await neha.api.assistant()).conversations;
    expect((await neha.api.conversation(saved!.id)).messages.at(-1)).toEqual({ role: 'assistant', text: 'Partly' });
  });

  test('stops on request, but only for whoever asked', async () => {
    answer = async function* ({ signal }) {
      yield 'Partly';
      while (!signal.aborted) await Bun.sleep(5);
      signal.throwIfAborted();
    };
    let id = '';
    let isDone = false;
    const asking = neha.api.askAssistant({ text: 'Hi' }, (event) => {
      if (event.type === 'start') id = event.conversation.id;
    });
    void asking.then(() => (isDone = true));
    while (!id) await Bun.sleep(5);
    await dev.api.stopAnswer(id);
    await Bun.sleep(50);
    expect(isDone).toBe(false);
    await neha.api.stopAnswer(id);
    await asking;
    expect((await neha.api.conversation(id)).messages).toHaveLength(2);
  });

  test('sends only recent messages, always from a question on', () => {
    const pairs = (count: number, text = 'x') =>
      Array.from({ length: count * 2 }, (_, i) => ({ role: i % 2 ? ('assistant' as const) : ('user' as const), text }));
    expect(recent(pairs(3))).toHaveLength(6);
    expect(recent(pairs(50))).toHaveLength(40);
    expect(recent(pairs(50))[0]!.role).toBe('user');
    expect(recent(pairs(3, 'x'.repeat(60_000)))).toHaveLength(2);
  });
});

test('without a model the assistant says so', async () => {
  const bare = await startTestApp('assistant_off');
  try {
    const olga = await bare.addUser('Olga');
    expect((await olga.api.assistant()).model).toBeNull();
    expect((await failure(ask(olga, 'Hi'))).code).toBe('no_model');
  } finally {
    await bare.stop();
  }
});

test('only maintainers see and change a project’s prompts', async () => {
  const { id } = await t.addProject({ maintainer: neha, developer: dev });
  expect(await neha.api.projectPrompts(id)).toEqual({ personality: '', replies: '', protocol: '' });
  const prompts = { personality: 'Kind', replies: 'Short', protocol: 'No dates' };
  await neha.api.updateProjectPrompts(id, { ...prompts, replies: 'Long' });
  await neha.api.updateProjectPrompts(id, prompts);
  expect(await neha.api.projectPrompts(id)).toEqual(prompts);
  expect((await failure(dev.api.projectPrompts(id))).status).toBe(403);
  expect((await failure(dev.api.updateProjectPrompts(id, prompts))).status).toBe(403);
});
