import { statusLabels, type TaskSummary } from '@cadence/contracts';
import { connect } from '../connect.ts';
import { paint, table, type Io } from '../io.ts';

export async function tasks(io: Io): Promise<number> {
  const { api } = await connect(io);
  const { toReview, mine } = await api.dashboard();
  if (!toReview.length && !mine.length) io.print('Nothing is waiting for you.');
  printGroup(io, 'Waiting for your review', toReview);
  printGroup(io, 'Assigned to you', mine);
  return 0;
}

function printGroup(io: Io, title: string, group: TaskSummary[]) {
  if (!group.length) return;
  io.print(paint(io, 'dim', title));
  const rows = group.map((task) => [
    task.key,
    statusLabels[task.status],
    task.dueOn ? `due ${task.dueOn}` : '',
    task.title,
  ]);
  for (const line of table(rows)) io.print(`  ${line}`);
}
