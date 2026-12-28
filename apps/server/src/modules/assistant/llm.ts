import type { ChatMessage, LlmProvider } from '@cadence/contracts';
import { z } from 'zod';
import { AppError } from '../../lib/errors.ts';
import type { Send } from '../../lib/outbound.ts';

export interface LlmRequest {
  system: string;
  /** Starts and ends with one from the user. */
  messages: ChatMessage[];
  signal: AbortSignal;
}

/** A language model. The rest of the server doesn't know whose it is. */
export interface Llm {
  provider: LlmProvider;
  model: string;
  /** The answer, piece by piece. Throws an AppError when the model can't or won't answer. */
  answer: (request: LlmRequest) => AsyncGenerator<string>;
}

export interface LlmOptions {
  provider: LlmProvider;
  /** Where the API is, including its version, such as http://localhost:11434/v1. */
  url?: string | undefined;
  model?: string | undefined;
  apiKey?: string | undefined;
  send: Send;
}

/** A failure whose cause is for the server's log, not for the person who asked. */
export class LlmError extends AppError {
  constructor(code: string, message: string, detail: string) {
    super(502, code, message);
    this.cause = detail;
  }
}

type Finish = 'complete' | 'cut_off' | 'refused';

/** What differs between providers. To add one, add it here and to llmProviderSchema. */
interface Protocol {
  url: string;
  model?: string;
  path: (model: string) => string;
  headers: (apiKey: string) => Record<string, string>;
  body: (model: string, request: LlmRequest) => unknown;
  /** One event of the streamed answer. */
  read: (event: unknown) => { text?: string | undefined; finish?: Finish | undefined };
}

const geminiEvent = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({ parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional() })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
});

const openaiEvent = z.object({
  choices: z
    .array(
      z.object({
        delta: z.object({ content: z.string().nullish(), refusal: z.string().nullish() }).nullish(),
        finish_reason: z.string().nullish(),
      }),
    )
    .optional(),
});

const anthropicEvent = z.object({
  delta: z
    .object({ type: z.string().optional(), text: z.string().optional(), stop_reason: z.string().nullish() })
    .optional(),
});

const finishFrom = (reason: string | null | undefined, cutOff: string, refused: (reason: string) => boolean) => {
  if (!reason) return undefined;
  if (reason === cutOff) return 'cut_off';
  return refused(reason) ? 'refused' : 'complete';
};

const protocols: Record<LlmProvider, Protocol> = {
  gemini: {
    url: 'https://generativelanguage.googleapis.com/v1beta',
    // Google keeps this pointing to its newest Flash model.
    model: 'gemini-flash-latest',
    path: (model) => `/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
    headers: (apiKey) => ({ 'x-goog-api-key': apiKey }),
    body: (_model, { system, messages }) => ({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map(({ role, text }) => ({ role: role === 'user' ? 'user' : 'model', parts: [{ text }] })),
    }),
    read(event) {
      const { candidates, promptFeedback } = geminiEvent.parse(event);
      if (promptFeedback?.blockReason) return { finish: 'refused' };
      const candidate = candidates?.[0];
      const parts = candidate?.content?.parts ?? [];
      return {
        text: parts.map((part) => (part.thought ? '' : (part.text ?? ''))).join(''),
        finish: finishFrom(candidate?.finishReason, 'MAX_TOKENS', (reason) => reason !== 'STOP'),
      };
    },
  },
  openai: {
    url: 'https://api.openai.com/v1',
    path: () => '/chat/completions',
    headers: (apiKey) => ({ authorization: `Bearer ${apiKey}` }),
    body: (model, { system, messages }) => ({
      model,
      stream: true,
      messages: [{ role: 'system', content: system }, ...messages.map(({ role, text }) => ({ role, content: text }))],
    }),
    read(event) {
      const choice = openaiEvent.parse(event).choices?.[0];
      if (choice?.delta?.refusal) return { finish: 'refused' };
      return {
        text: choice?.delta?.content ?? '',
        finish: finishFrom(choice?.finish_reason, 'length', (reason) => reason === 'content_filter'),
      };
    },
  },
  anthropic: {
    url: 'https://api.anthropic.com/v1',
    path: () => '/messages',
    headers: (apiKey) => ({ 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' }),
    body: (model, { system, messages }) => ({
      model,
      stream: true,
      // Required by this API.
      max_tokens: 16_000,
      system,
      messages: messages.map(({ role, text }) => ({ role, content: text })),
    }),
    read(event) {
      const { delta } = anthropicEvent.parse(event);
      return {
        text: delta?.type === 'text_delta' ? delta.text : '',
        finish: finishFrom(delta?.stop_reason, 'max_tokens', (reason) => reason === 'refusal'),
      };
    },
  },
};

export function createLlm({ provider, url, model: chosenModel, apiKey, send }: LlmOptions): Llm {
  const protocol = protocols[provider];
  const model = chosenModel ?? protocol.model;
  if (!model) throw new Error(`Choose a model for ${provider}`);
  const address = `${(url ?? protocol.url).replace(/\/+$/, '')}${protocol.path(model)}`;

  return {
    provider,
    model,
    async *answer(request) {
      const response = await send(address, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(apiKey && protocol.headers(apiKey)) },
        body: JSON.stringify(protocol.body(model, request)),
        signal: request.signal,
      });
      if (!response.ok || !response.body) throw await failureFrom(response);

      let isEmpty = true;
      let finish: Finish | undefined;
      for await (const event of readEvents(response.body)) {
        // Every provider reports a failure halfway like this.
        if (event && typeof event === 'object' && 'error' in event && event.error) {
          throw new LlmError('model_failed', 'The model stopped before it finished. Try again.', JSON.stringify(event.error));
        }
        const part = protocol.read(event);
        if (part.text) {
          isEmpty &&= !part.text.trim();
          yield part.text;
        }
        finish = part.finish ?? finish;
        if (finish === 'refused') throw new AppError(502, 'refused', 'The model declined to answer this.');
      }
      if (finish === 'cut_off') yield '\n\n*This answer was cut off, because it reached the model’s limit.*';
      else if (isEmpty) throw new LlmError('model_failed', 'The model gave an empty answer. Try again.', 'Empty answer');
    },
  };
}

async function failureFrom(response: Response): Promise<LlmError> {
  const body = await response.text().catch(() => '');
  const detail = `${response.status} ${body.slice(0, 1000)}`;
  if (response.status === 401 || response.status === 403) {
    return new LlmError('model_refused_key', 'The model’s provider did not accept the server’s key.', detail);
  }
  if (response.status === 429) {
    return new LlmError('model_busy', 'The model is busy, or its usage limit is reached. Try again later.', detail);
  }
  return new LlmError('model_failed', 'The model could not answer. Try again in a moment.', detail);
}

/** The JSON in a stream of server-sent events. */
async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<unknown> {
  const decoder = new TextDecoder();
  let rest = '';
  const parse = (line: string): unknown[] => {
    const data = line.startsWith('data:') ? line.slice(5).trim() : '';
    return data && data !== '[DONE]' ? [JSON.parse(data)] : [];
  };
  for await (const bytes of body) {
    const lines = (rest + decoder.decode(bytes, { stream: true })).split('\n');
    rest = lines.pop()!;
    for (const line of lines) yield* parse(line);
  }
  yield* parse(rest);
}
