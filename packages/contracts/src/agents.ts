import { z } from 'zod';
import { userRefSchema } from './models.ts';

/** Work that Cadence does on a task in the background when someone asks for it. Each agent leaves a report. */
export const agentNameSchema = z.enum(['plan_eval']);
export type AgentName = z.infer<typeof agentNameSchema>;

export const agentRunStatusSchema = z.enum(['running', 'done', 'failed']);

/** Something of the project that an agent read. */
export const agentSourceSchema = z.object({
  kind: z.enum(['rule', 'skill', 'document']),
  name: z.string(),
  /** Too long to read to the end. */
  isPartial: z.boolean(),
});
export type AgentSource = z.infer<typeof agentSourceSchema>;

const run = z.object({
  id: z.uuid(),
  startedBy: userRefSchema,
  startedAt: z.iso.datetime(),
  /** The version of the solution it is about. */
  taskVersion: z.number(),
});

export const agentReportSchema = run.extend({
  finishedAt: z.iso.datetime(),
  /** Markdown. */
  text: z.string(),
  sources: z.array(agentSourceSchema),
});
export type AgentReport = z.infer<typeof agentReportSchema>;

/** Where one agent stands on one task. */
export const agentStateSchema = z.object({
  /** Whether the server has a model set up. */
  isAvailable: z.boolean(),
  /** Set while it runs, with what it is doing now. */
  running: run.extend({ step: z.string() }).nullable(),
  /** Why the latest run failed. Null when it didn't. */
  problem: z.string().nullable(),
  /** From the latest run that finished. A later one that fails leaves it in place. */
  report: agentReportSchema.nullable(),
});
export type AgentState = z.infer<typeof agentStateSchema>;
