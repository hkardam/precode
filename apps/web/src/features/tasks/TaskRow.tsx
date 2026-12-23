import type { TaskSummary } from '@precode/contracts';
import { Avatar } from '@precode/ui';
import { Link } from 'react-router';
import { dueLabel } from '../../lib/format.ts';
import { StatusBadge } from '../../lib/status.tsx';

export function TaskRow({ task }: { task: TaskSummary }) {
  return (
    <li className="pc-list__row">
      <span className="pc-list__status">
        <StatusBadge status={task.status} />
      </span>
      <div className="pc-list__main">
        <Link className="pc-list__title cover-link" to={`/tasks/${task.key}`}>
          {task.title}
        </Link>
        <div className="pc-list__meta">
          <span className="pc-mono">{task.key}</span>
          <span>{task.project.name}</span>
          <span>{dueLabel(task.dueOn, task.status === 'done')}</span>
        </div>
      </div>
      <span className="visually-hidden">Assigned to {task.assignee.name}</span>
      <Avatar name={task.assignee.name} />
    </li>
  );
}
