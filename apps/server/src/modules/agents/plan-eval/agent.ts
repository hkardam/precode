import type { TaskDetail } from '@cadence/contracts';
import { findPrompts } from '../../assistant/prompts.ts';
import type { Agent } from '../agent.ts';
import { instructionsFor } from '../instructions.ts';
import { gatherKnowledge } from '../knowledge.ts';
import { taskText } from '../task-text.ts';
import { job } from './job.ts';

/** Compares the plan of a task with the project's documents and coding rules, before a reviewer approves it. */
export const planEval: Agent<TaskDetail> = {
  name: 'plan_eval',
  firstStep: 'Reading the plan',
  async run(task, tools) {
    const plan = taskText(task);
    const knowledge = await gatherKnowledge(tools, { projectId: task.project.id, repos: task.repos, work: plan });

    await tools.step('Evaluating the plan');
    const report = await tools.ask({
      system: instructionsFor(job, await findPrompts(tools.db, task.project.id)),
      text: `${plan}\n\n<knowledge>\n${knowledge.text}\n</knowledge>`,
    });
    return { report, sources: knowledge.sources };
  },
};
