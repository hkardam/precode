import type { AgentName, AgentState } from '@cadence/contracts';
import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { agentRuns, users } from '../../db/schema.ts';

/** What people see of an agent on a task. Call it only for someone who can see the task. */
export async function findAgentState(
  db: Db,
  agent: AgentName,
  taskNumber: number,
  isAvailable: boolean,
): Promise<AgentState> {
  const latest = async (status?: 'done') => {
    const [found] = await db
      .select({ run: agentRuns, startedBy: { id: users.id, name: users.name } })
      .from(agentRuns)
      .innerJoin(users, eq(users.id, agentRuns.startedById))
      .where(
        and(
          eq(agentRuns.taskNumber, taskNumber),
          eq(agentRuns.agent, agent),
          status && eq(agentRuns.status, status),
        ),
      )
      .orderBy(desc(agentRuns.startedAt))
      .limit(1);
    if (!found) return null;
    const { id, taskVersion, startedAt } = found.run;
    return { ...found.run, seen: { id, taskVersion, startedAt: startedAt.toISOString(), startedBy: found.startedBy } };
  };

  const last = await latest();
  const done = last && last.status !== 'done' ? await latest('done') : last;
  return {
    isAvailable,
    running: last?.status === 'running' ? { ...last.seen, step: last.step } : null,
    problem: last?.status === 'failed' ? last.problem : null,
    report: done && {
      ...done.seen,
      finishedAt: (done.finishedAt ?? done.startedAt).toISOString(),
      text: done.report ?? '',
      sources: done.sources,
    },
  };
}
