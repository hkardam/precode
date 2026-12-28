import { askAssistantSchema, projectPromptsSchema, type AnswerEvent } from '@cadence/contracts';
import type { Server } from 'bun';
import { Hono } from 'hono';
import { stream } from 'hono/streaming';
import type { Db } from '../../db/client.ts';
import { AppError, conflict } from '../../lib/errors.ts';
import { idFrom, projectIdFrom as projectId, readBody, type AppEnv } from '../../lib/http.ts';
import { LlmError, type Llm } from './llm.ts';
import { getPrompts, updatePrompts } from './prompts.ts';
import {
  deleteConversation,
  getAssistant,
  getConversation,
  prepareQuestion,
  saveAnswer,
  systemPrompt,
} from './service.ts';

type AssistantEnv = AppEnv & { Bindings: { server?: Server<unknown> } };

const longestAnswerMs = 10 * 60_000;

export function assistantRoutes(db: Db, { llm, logError }: { llm: Llm | null; logError: (error: unknown) => void }) {
  /** Answers being written, by who asked and the conversation. In memory, so they are only known to this server. */
  const running = new Map<string, AbortController>();
  const keyOf = (userId: string, conversationId: string) => `${userId} ${conversationId}`;

  return new Hono<AssistantEnv>()
    .get('/', async (c) => c.json(await getAssistant(db, c.var.actor, llm)))
    .get('/conversations/:id', async (c) =>
      c.json(await getConversation(db, c.var.actor, idFrom(c.req.param('id'), 'Conversation'))),
    )
    .delete('/conversations/:id', async (c) => {
      await deleteConversation(db, c.var.actor, idFrom(c.req.param('id'), 'Conversation'));
      return c.body(null, 204);
    })
    .post('/conversations/:id/stop', (c) => {
      running.get(keyOf(c.var.actor.id, idFrom(c.req.param('id'), 'Conversation')))?.abort();
      return c.body(null, 204);
    })
    .post('/messages', async (c) => {
      if (!llm) throw conflict('no_model', 'The assistant is not set up on this server.');
      const { actor } = c.var;
      const question = await prepareQuestion(db, actor, await readBody(c, askAssistantSchema));

      // Bun closes a connection that is quiet for 10 seconds, and models can think for longer.
      c.env?.server?.timeout(c.req.raw, 0);
      c.header('content-type', 'application/x-ndjson; charset=utf-8');
      c.header('cache-control', 'no-store');
      // Asks nginx not to hold the answer back until it is complete.
      c.header('x-accel-buffering', 'no');
      return stream(c, async (out) => {
        const stopped = new AbortController();
        out.onAbort(() => stopped.abort());
        const key = keyOf(actor.id, question.conversation.id);
        running.set(key, stopped);
        const send = (event: AnswerEvent) => out.write(`${JSON.stringify(event)}\n`);

        let answer = '';
        try {
          await send({ type: 'start', conversation: question.conversation });
          try {
            const signal = AbortSignal.any([stopped.signal, AbortSignal.timeout(longestAnswerMs)]);
            for await (const text of llm.answer({ system: systemPrompt, messages: question.messages, signal })) {
              answer += text;
              await send({ type: 'text', text });
            }
          } catch (error) {
            // Whoever stops an answer keeps what they had read.
            if (!stopped.signal.aborted) throw error;
          }
          if (answer.trim()) await saveAnswer(db, actor, question, answer);
          await send({ type: 'end' });
        } catch (error) {
          const known = error instanceof AppError ? error : null;
          if (!known || known instanceof LlmError) logError(error);
          await send({
            type: 'error',
            code: known?.code ?? 'model_failed',
            message: known?.message ?? 'The assistant could not answer. Try again in a moment.',
          });
        } finally {
          if (running.get(key) === stopped) running.delete(key);
        }
      });
    });
}

/** Mounted under /projects/:projectId. */
export function promptRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/prompts', async (c) => c.json(await getPrompts(db, c.var.actor, projectId(c))))
    .put('/prompts', async (c) =>
      c.json(await updatePrompts(db, c.var.actor, projectId(c), await readBody(c, projectPromptsSchema))),
    );
}
