import { expect, test } from 'bun:test';
import type { Send } from '../../lib/outbound.ts';
import { createLlm, type LlmOptions } from './llm.ts';

const messages = [
  { role: 'user' as const, text: 'Hi' },
  { role: 'assistant' as const, text: 'Hello' },
  { role: 'user' as const, text: 'Plan?' },
];

/** Answers with these events, cut into pieces at awkward places, and keeps the call it got. */
function fake(events: unknown[], ending = '') {
  const calls: { url: string; headers: Headers; body: any }[] = [];
  const bytes = new TextEncoder().encode(events.map((event) => `data: ${JSON.stringify(event)}\r\n\r\n`).join('') + ending);
  const send: Send = async (url, init) => {
    calls.push({ url, headers: new Headers(init?.headers), body: JSON.parse(String(init?.body)) });
    return new Response(
      new ReadableStream({
        start(controller) {
          for (let at = 0; at < bytes.length; at += 7) controller.enqueue(bytes.slice(at, at + 7));
          controller.close();
        },
      }),
    );
  };
  return { send, calls };
}

async function answerOf(options: LlmOptions) {
  let answer = '';
  const request = { system: 'Be kind', messages, signal: new AbortController().signal };
  for await (const text of createLlm(options).answer(request)) answer += text;
  return answer;
}
const codeOf = (options: LlmOptions) => answerOf(options).then(() => null, (error) => error.code);

test('Gemini is asked in its own format, and its thoughts are left out', async () => {
  const { send, calls } = fake([
    { candidates: [{ content: { parts: [{ text: 'hmm', thought: true }] } }] },
    { candidates: [{ content: { parts: [{ text: 'Sí 🎉' }] } }] },
    { candidates: [{ content: { parts: [{ text: '!' }] }, finishReason: 'STOP' }] },
  ]);
  expect(await answerOf({ provider: 'gemini', apiKey: 'key', send })).toBe('Sí 🎉!');
  expect(calls[0]!.url).toBe(
    'https://generativelanguage.googleapis.com/v1beta/models/gemini-flash-latest:streamGenerateContent?alt=sse',
  );
  expect(calls[0]!.headers.get('x-goog-api-key')).toBe('key');
  expect(calls[0]!.body).toEqual({
    systemInstruction: { parts: [{ text: 'Be kind' }] },
    contents: [
      { role: 'user', parts: [{ text: 'Hi' }] },
      { role: 'model', parts: [{ text: 'Hello' }] },
      { role: 'user', parts: [{ text: 'Plan?' }] },
    ],
  });
});

test('a server of your own needs only an address and a model', async () => {
  const { send, calls } = fake(
    [
      { choices: [{ delta: { role: 'assistant', content: null } }] },
      { choices: [{ delta: { content: 'Yes' }, finish_reason: 'stop' }] },
      { choices: [], usage: {} },
    ],
    'data: [DONE]\n\n',
  );
  expect(await answerOf({ provider: 'openai', url: 'http://localhost:11434/v1/', model: 'some-model', send })).toBe('Yes');
  expect(calls[0]!.url).toBe('http://localhost:11434/v1/chat/completions');
  expect(calls[0]!.headers.has('authorization')).toBe(false);
  expect(calls[0]!.body).toMatchObject({ model: 'some-model', stream: true, messages: { 0: { role: 'system' }, length: 4 } });
});

test('Claude is asked in its own format', async () => {
  const { send, calls } = fake([
    { type: 'message_start', message: {} },
    { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'hmm' } },
    { type: 'content_block_delta', delta: { type: 'text_delta', text: 'Yes' } },
    { type: 'message_delta', delta: { stop_reason: 'end_turn', stop_sequence: null } },
    { type: 'message_stop' },
  ]);
  expect(await answerOf({ provider: 'anthropic', model: 'some-claude', apiKey: 'key', send })).toBe('Yes');
  expect(calls[0]!.url).toBe('https://api.anthropic.com/v1/messages');
  expect(calls[0]!.headers.get('x-api-key')).toBe('key');
  expect(calls[0]!.body).toMatchObject({ model: 'some-claude', system: 'Be kind', messages: { length: 3 } });
});

test('refusals, cut off answers and failures are told apart', async () => {
  const gemini = (events: unknown[]) => ({ provider: 'gemini' as const, send: fake(events).send });
  expect(await codeOf(gemini([{ promptFeedback: { blockReason: 'SAFETY' } }]))).toBe('refused');
  expect(await codeOf(gemini([{ candidates: [{ finishReason: 'SAFETY' }] }]))).toBe('refused');
  expect(await codeOf(gemini([{ error: { message: 'overloaded' } }]))).toBe('model_failed');
  expect(await codeOf(gemini([]))).toBe('model_failed');
  const long = [{ candidates: [{ content: { parts: [{ text: 'Long' }] }, finishReason: 'MAX_TOKENS' }] }];
  expect(await answerOf(gemini(long))).toMatch(/^Long\n\n\*This answer was cut off/);
  const status = (code: number) => ({ provider: 'gemini' as const, send: async () => new Response('no', { status: code }) });
  expect(await codeOf(status(403))).toBe('model_refused_key');
  expect(await codeOf(status(429))).toBe('model_busy');
  expect(await codeOf(status(302))).toBe('model_failed');
});
