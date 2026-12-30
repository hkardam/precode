import type { AgentState, atVersionSchema } from '@cadence/contracts';
import type { z } from 'zod';
import type { Db } from '../../../db/client.ts';
import { conflict } from '../../../lib/errors.ts';
import { assertCan, assertVersion } from '../../tasks/guards.ts';
import type { Actor } from '../../tasks/policy.ts';
import { getTask, lockTask, numberFrom } from '../../tasks/repository.ts';
import type { AgentRunner } from '../runner.ts';
import { findAgentState } from '../runs.ts';
import { planEval } from './agent.ts';

export async function getPlanEval(db: Db, runner: AgentRunner, actor: Actor, key: string): Promise<AgentState> {
  const number = numberFrom(key);
  // Also checks that the actor can see the task.
  await getTask(db, actor, number);
  return findAgentState(db, planEval.name, number, runner.isAvailable);
}

/** Names the version on screen, so nobody gets a report about a plan they never saw. */
export async function startPlanEval(
  db: Db,
  runner: AgentRunner,
  actor: Actor,
  key: string,
  { version }: z.output<typeof atVersionSchema>,
): Promise<AgentState> {
  const taskNumber = numberFrom(key);
  const task = await db.transaction(async (tx) => {
    const { task, member } = await lockTask(tx, actor, taskNumber);
    if (!task.isCadenceOn) throw conflict('cadence_off', 'Cadence is off in this project.');
    assertCan(task, member, 'evaluate', 'evaluate this plan');
    assertVersion(task, version);
    return getTask(tx, actor, taskNumber);
  });
  await runner.start(planEval, task, { actor, taskNumber, taskVersion: version });
  return findAgentState(db, planEval.name, taskNumber, runner.isAvailable);
}
