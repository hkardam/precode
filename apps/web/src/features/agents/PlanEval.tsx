import type { AgentState, TaskDetail } from '@cadence/contracts';
import { Button } from '@cadence/ui';
import { messageOf } from '../../lib/api.ts';
import { AgentReportView } from './AgentReportView.tsx';
import { usePlanEval } from './usePlanEval.ts';

/** The end of the solution while it is in review: a button to evaluate it, and the latest report below. */
export function PlanEval({ task }: { task: TaskDetail }) {
  const { state, start } = usePlanEval(task);
  const { data } = state;
  const isRunning = start.isPending || Boolean(data?.running);
  const canStart = task.can.evaluate;
  // Guests only see what is there.
  if (!canStart && !data?.report && !data?.running) return null;

  return (
    <>
      <div className="pad__foot">
        <span className="small pc-muted" role="status">
          {data ? <Status state={data} /> : state.isError && messageOf(state.error)}
        </span>
        <span className="pc-spacer" />
        {canStart && (
          <Button icon="assistant" disabled={!data?.isAvailable || isRunning} onClick={() => start.mutate()}>
            {isRunning ? 'Evaluating…' : data?.report ? 'Evaluate again' : 'Evaluate plan'}
          </Button>
        )}
      </div>
      {data?.report && <AgentReportView title="Plan evaluation" report={data.report} version={task.version} />}
    </>
  );
}

function Status({ state: { isAvailable, running, problem } }: { state: AgentState }) {
  if (running) return `${running.step}… Started by ${running.startedBy.name}.`;
  if (!isAvailable) return 'Cadence can’t evaluate plans yet, because no model is set up on this server.';
  if (problem) return <span className="form-error">The last evaluation failed. {problem}</span>;
  return 'Cadence compares the plan with the project’s documents and coding rules.';
}
