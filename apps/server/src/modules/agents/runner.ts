import { eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { agentRuns } from '../../db/schema.ts';
import { AppError, conflict } from '../../lib/errors.ts';
import { LlmError, type Llm } from '../assistant/llm.ts';
import type { Actor } from '../tasks/policy.ts';
import type { Agent, AgentTools } from './agent.ts';

const longestRunMs = 10 * 60_000;
const interrupted = 'The server restarted before this was finished. Run it again.';

export interface AgentSubject {
  actor: Actor;
  taskNumber: number;
  taskVersion: number;
}

export interface AgentRunnerOptions {
  db: Db;
  /** Null when no model is set up. */
  llm: Llm | null;
  logError?: (error: unknown) => void;
}

/** Runs agents in the background, so nobody has to keep the page open. Runs live in this process: use one server. */
export function createAgentRunner({ db, llm, logError = console.error }: AgentRunnerOptions) {
  const stopping = new AbortController();
  const running = new Set<Promise<void>>();

  const finish = (id: string, values: Partial<typeof agentRuns.$inferInsert>) =>
    db.update(agentRuns).set({ ...values, finishedAt: new Date() }).where(eq(agentRuns.id, id));

  async function work<Input>(id: string, agent: Agent<Input>, input: Input, model: Llm) {
    const timeout = AbortSignal.timeout(longestRunMs);
    const signal = AbortSignal.any([stopping.signal, timeout]);
    const tools: AgentTools = {
      db,
      async ask({ system, text }) {
        let answer = '';
        for await (const part of model.answer({ system, messages: [{ role: 'user', text }], signal })) answer += part;
        return answer;
      },
      async step(name) {
        signal.throwIfAborted();
        await db.update(agentRuns).set({ step: name }).where(eq(agentRuns.id, id));
      },
    };
    try {
      const { report, sources } = await agent.run(input, tools);
      // Postgres can't store this one character.
      await finish(id, { status: 'done', report: report.replaceAll('\0', '').trim(), sources });
    } catch (error) {
      const known = error instanceof AppError ? error : null;
      if (!signal.aborted && (!known || known instanceof LlmError)) logError(error);
      const problem = stopping.signal.aborted
        ? interrupted
        : timeout.aborted
          ? 'This took too long, so it was stopped. Try again later.'
          : (known?.message ?? 'Something went wrong on our side. Try again in a moment.');
      await finish(id, { status: 'failed', problem });
    }
  }

  return {
    isAvailable: llm !== null,

    /** Returns once the run is saved, not when it is finished. */
    async start<Input>(agent: Agent<Input>, input: Input, { actor, taskNumber, taskVersion }: AgentSubject) {
      if (!llm) throw conflict('no_model', 'No model is set up on this server.');
      // The database allows one unfinished run per task and agent.
      const [run] = await db
        .insert(agentRuns)
        .values({ agent: agent.name, taskNumber, taskVersion, startedById: actor.id, step: agent.firstStep })
        .onConflictDoNothing()
        .returning({ id: agentRuns.id });
      if (!run) throw conflict('already_running', 'This is already running. Its report will show up here.');
      const job: Promise<void> = work(run.id, agent, input, llm)
        .catch(logError)
        .finally(() => running.delete(job));
      running.add(job);
    },

    /** Closes runs that a crash left open. Call it before the first start. */
    async recover() {
      await db
        .update(agentRuns)
        .set({ status: 'failed', problem: interrupted, finishedAt: new Date() })
        .where(eq(agentRuns.status, 'running'));
    },

    async stop() {
      stopping.abort();
      await Promise.all(running);
    },
  };
}
export type AgentRunner = ReturnType<typeof createAgentRunner>;
