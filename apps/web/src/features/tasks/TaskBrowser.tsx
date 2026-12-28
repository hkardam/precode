import { plainText, type TaskFilter, type TaskStatus, type TaskSummary } from '@cadence/contracts';
import { Avatar, Chip, EmptyState, Segmented } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { queries } from '../../lib/api.ts';
import { dueLabel } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { StatusBadge } from '../../lib/status.tsx';
import { useDebounced } from '../../lib/useDebounced.ts';
import { byUrgency } from './order.ts';
import { TaskRow } from './TaskRow.tsx';

const columns: { title: string; statuses: TaskStatus[] }[] = [
  { title: 'Open', statuses: ['open'] },
  { title: 'Solution draft', statuses: ['draft', 'changes'] },
  { title: 'In review', statuses: ['submitted'] },
  { title: 'Ready for agents', statuses: ['approved'] },
  { title: 'In progress', statuses: ['in_progress'] },
  { title: 'Done', statuses: ['done'] },
];

const peopleOptions = [
  ['everyone', 'Everyone'],
  ['assigned', 'Assigned to me'],
  ['created', 'Created by me'],
  ['reviewing', 'I review'],
] as const;

/** Search, filters, and the tasks as a board or a list. Give a project to show only its tasks. */
export function TaskBrowser({ projectId }: { projectId?: string }) {
  const projects = useQuery(queries.projects());
  // Filters live in the address, so a filtered board can be shared and survives a reload.
  const [params, setParams] = useSearchParams();

  const people = peopleOptions.find(([value]) => value === params.get('people'))?.[0] ?? 'everyone';
  const search = params.get('search') ?? '';
  const filter: TaskFilter = {
    people,
    projectId: projectId ?? (params.get('project') || undefined),
    search: useDebounced(search.trim(), 200) || undefined,
  };
  const tasks = useQuery(queries.tasks(filter));
  const view = params.get('view') === 'list' ? 'list' : 'board';

  function setParam(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(name, value);
        else next.delete(name);
        return next;
      },
      { replace: true },
    );
  }

  return (
    <>
      <div className="toolbar">
        <input
          className="pc-input"
          type="search"
          placeholder="Search tasks"
          aria-label="Search tasks"
          value={search}
          onChange={(event) => setParam('search', event.target.value)}
        />
        {!projectId && (
          <select
            className="pc-select pc-select--md"
            aria-label="Project"
            value={params.get('project') ?? ''}
            onChange={(event) => setParam('project', event.target.value)}
          >
            <option value="">All projects</option>
            {projects.data?.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        )}
        <select
          className="pc-select pc-select--md"
          aria-label="People"
          value={people}
          onChange={(event) => setParam('people', event.target.value === 'everyone' ? '' : event.target.value)}
        >
          {peopleOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <span className="pc-spacer" />
        <Segmented
          label="View"
          value={view}
          options={[
            { value: 'board', label: 'Board' },
            { value: 'list', label: 'List' },
          ]}
          onChange={(next) => setParam('view', next === 'list' ? 'list' : '')}
        />
      </div>
      <Loaded query={tasks}>
        {(list) =>
          list.length === 0 ? (
            <div className="pc-card">
              {filter.search || people !== 'everyone' || (filter.projectId && !projectId) ? (
                <EmptyState title="No tasks match">Change the filters, or create a task.</EmptyState>
              ) : (
                <EmptyState title="No tasks yet">New tasks appear here.</EmptyState>
              )}
            </div>
          ) : view === 'list' ? (
            <div className="pc-card">
              <ul className="pc-list">
                {list.toSorted(byUrgency).map((task) => (
                  <TaskRow key={task.key} task={task} />
                ))}
              </ul>
            </div>
          ) : (
            <Board tasks={list} />
          )
        }
      </Loaded>
    </>
  );
}

function Board({ tasks }: { tasks: TaskSummary[] }) {
  return (
    <div className="board">
      {columns.map(({ title, statuses }) => {
        const inColumn = tasks.filter((task) => statuses.includes(task.status)).toSorted(byUrgency);
        return (
          <section key={title} className="board__col" aria-label={title}>
            <div className="board__head">
              {statuses.includes('approved') && <span className="dot" />}
              {title}
              <span className="pc-spacer" />
              <span className="pc-count">{inColumn.length}</span>
            </div>
            {inColumn.map((task) => (
              <TaskCard key={task.key} task={task} />
            ))}
            {!inColumn.length && <div className="small pc-muted board__none">None</div>}
          </section>
        );
      })}
    </div>
  );
}

const nextStepLabels = { write: 'Write', review: 'Review' };

function TaskCard({ task }: { task: TaskSummary }) {
  return (
    <article className="pc-card tcard">
      <div className="pc-row-flex small">
        <span className="pc-mono pc-muted nw">{task.key}</span>
        <span className="pc-spacer" />
        <span className="pc-muted nw">{dueLabel(task.dueOn, task.status === 'done')}</span>
      </div>
      <h3>
        <Link className="cover-link" to={`/tasks/${task.key}`}>
          {task.title}
        </Link>
      </h3>
      {task.description && <p className="small pc-muted clamp">{plainText(task.description)}</p>}
      {task.labels.length > 0 && (
        <div className="chips">
          {task.labels.map((label) => (
            <Chip key={label}>{label}</Chip>
          ))}
        </div>
      )}
      <div className="pc-row-flex small">
        <StatusBadge status={task.status} />
        <span className="pc-spacer" />
        {task.nextStep ? (
          <span className="tcard__next nw">{nextStepLabels[task.nextStep]}</span>
        ) : (
          <>
            <span className="visually-hidden">Assigned to {task.assignee.name}</span>
            <Avatar name={task.assignee.name} size="sm" />
          </>
        )}
      </div>
    </article>
  );
}
