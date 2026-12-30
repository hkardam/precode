import type { AgentName, AgentSource } from '@cadence/contracts';
import type { Db } from '../../db/client.ts';

/** What the runner hands to an agent. */
export interface AgentTools {
  db: Db;
  /** Asks the model one thing and waits for the whole answer. */
  ask: (question: { system: string; text: string }) => Promise<string>;
  /** Tells the people who wait what happens now, such as "Reading the documents". */
  step: (name: string) => Promise<void>;
}

export interface AgentResult {
  /** Markdown. */
  report: string;
  sources: AgentSource[];
}

/**
 * One kind of work on a task. `run` is a workflow: plain code that takes its steps in order and asks the model where
 * judgement is needed. It never writes to the database. The runner saves what it returns.
 *
 * To add one: add its name to agentNameSchema, and a folder like plan-eval with its workflow, who may start it and routes.
 */
export interface Agent<Input> {
  name: AgentName;
  firstStep: string;
  run: (input: Input, tools: AgentTools) => Promise<AgentResult>;
}
