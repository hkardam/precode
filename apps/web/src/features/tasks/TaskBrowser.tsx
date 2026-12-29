import {
  plainText,
  rhythmDescriptions,
  rhythmLabels,
  type Project,
  type TaskFilter,
  type TaskSummary,
  type ViewConfig,
} from '@cadence/contracts';
import { Avatar, Button, EmptyState, Picker, Segmented, type PickerOption } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';
import { queries } from '../../lib/api.ts';
import { dueLabel } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { StatusBadge } from '../../lib/status.tsx';
import { TagChip, TagDot } from '../../lib/TagChip.tsx';
import { useDebounced } from '../../lib/useDebounced.ts';
import { byUrgency } from './order.ts';
import { SavedViews } from './SavedViews.tsx';
import { TaskRow } from './TaskRow.tsx';
import {
  configFromParams,
  defaultConfig,
  dueOptions,
  groupTasks,
  isSameConfig,
  matches,
  paramsFromConfig,
  statusOptions,
  type Group,
} from './view-config.ts';

const peopleOptions = [
  ['everyone', 'Everyone'],
  ['assigned', 'Assigned to me'],
  ['created', 'Created by me'],
  ['reviewing', 'I review'],
] as const;

/** Search, filters, and the tasks as a board or a list. Give a project to show only its tasks, with its saved views. */
export function TaskBrowser({ project }: { project?: Project }) {
  const projects = useQuery(queries.projects());
  const members = useQuery({ ...queries.members(project?.id ?? ''), enabled: project !== undefined });
  const [params, setParams] = useSearchParams();
  const config = configFromParams(params);
  const chosenProjectId = project?.id ?? (params.get('project') || undefined);
  const filter: TaskFilter = {
    people: config.people,
    projectId: chosenProjectId,
    search: useDebounced(config.search.trim(), 200) || undefined,
  };
  const tasks = useQuery(queries.tasks(filter));

  function show(next: ViewConfig, { saved, projectId }: { saved: string | null; projectId: string | null }) {
    const nextParams = paramsFromConfig(next);
    if (projectId) nextParams.set('project', projectId);
    if (saved) nextParams.set('saved', saved);
    setParams(nextParams, { replace: true });
  }
  const change = (changes: Partial<ViewConfig>) =>
    show({ ...config, ...changes }, { saved: params.get('saved'), projectId: params.get('project') });

  const all = tasks.data ?? [];
  const tags = project?.tags ?? [...new Map(all.flatMap((task) => task.tags).map((tag) => [tag.name, tag])).values()];
  const people = members.data ?? [...new Map(all.map(({ assignee }) => [assignee.id, assignee])).values()];
  const hasFilter = !isSameConfig({ ...config, groupBy: 'status', layout: 'board' }, defaultConfig);

  return (
    <>
      {project && (
        <SavedViews
          project={project}
          config={config}
          openId={params.get('saved')}
          onOpen={(view) => show(view?.config ?? defaultConfig, { saved: view?.id ?? null, projectId: null })}
        />
      )}
      <div className="toolbar">
        <input
          className="pc-input"
          type="search"
          placeholder="Search tasks"
          aria-label="Search tasks"
          maxLength={200}
          value={config.search}
          onChange={(event) => change({ search: event.target.value })}
        />
        {!project && (
          <select
            className="pc-select pc-select--md"
            aria-label="Project"
            value={params.get('project') ?? ''}
            onChange={(event) => show(config, { saved: null, projectId: event.target.value })}
          >
            <option value="">All projects</option>
            {projects.data?.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
        <select
          className="pc-select pc-select--md"
          aria-label="People"
          value={config.people}
          onChange={(event) => change({ people: event.target.value as ViewConfig['people'] })}
        >
          {peopleOptions.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <Filter
          label="Status"
          options={statusOptions}
          selected={config.statuses}
          onChange={(statuses) => change({ statuses: statuses as ViewConfig['statuses'] })}
        />
        <Filter
          label="Tags"
          options={tags.map(({ name, color }) => ({ value: name, label: name, mark: <TagDot color={color} /> }))}
          selected={config.tags}
          onChange={(names) => change({ tags: names })}
        />
        <Filter
          label="Assignee"
          options={people.map(({ id, name }) => ({ value: id, label: name }))}
          selected={config.assigneeIds}
          unknown="Someone who left"
          onChange={(assigneeIds) => change({ assigneeIds })}
        />
        <Filter
          label="Due"
          options={dueOptions}
          selected={config.due}
          onChange={(due) => change({ due: due as ViewConfig['due'] })}
        />
        {hasFilter && (
          <Button variant="ghost" onClick={() => change({ ...defaultConfig, groupBy: config.groupBy, layout: config.layout })}>
            Clear filters
          </Button>
        )}
        <div className="toolbar__layout">
          <select
            className="pc-select pc-select--md"
            aria-label="Group by"
            value={config.groupBy}
            onChange={(event) => change({ groupBy: event.target.value as ViewConfig['groupBy'] })}
          >
            <option value="status">Group by status</option>
            <option value="assignee">Group by assignee</option>
            <option value="due">Group by due date</option>
          </select>
          <Segmented
            label="Layout"
            value={config.layout}
            options={[
              { value: 'board', label: 'Board' },
              { value: 'list', label: 'List' },
            ]}
            onChange={(layout) => change({ layout })}
          />
        </div>
      </div>
      <Loaded query={tasks}>
        {(list) => {
          const shown = list.filter((task) => matches(task, config)).toSorted(byUrgency);
          if (!shown.length) {
            return (
              <div className="pc-card">
                {hasFilter || (chosenProjectId && !project) ? (
                  <EmptyState title="No tasks match">Change the filters, or create a task.</EmptyState>
                ) : (
                  <EmptyState title="No tasks yet">New tasks appear here.</EmptyState>
                )}
              </div>
            );
          }
          const groups = groupTasks(shown, config);
          return config.layout === 'list' ? <List groups={groups} /> : <Board groups={groups} />;
        }}
      </Loaded>
    </>
  );
}

interface FilterProps {
  label: string;
  options: PickerOption[];
  selected: string[];
  /** Names a chosen value that is no longer an option, so it can still be turned off. */
  unknown?: string;
  onChange: (selected: string[]) => void;
}

function Filter({ label, options, selected, unknown, onChange }: FilterProps) {
  const gone = selected
    .filter((value) => !options.some((option) => option.value === value))
    .map((value) => ({ value, label: unknown ?? value }));
  const all = [...options, ...gone];
  const names = all.filter(({ value }) => selected.includes(value)).map((option) => option.label);
  const summary = names.length > 1 ? `${names.length} chosen` : names[0];
  return (
    <Picker
      label={summary ? `${label}: ${names.join(', ')}` : label}
      triggerClassName={summary ? 'pc-btn filter--on' : 'pc-btn'}
      trigger={summary ? `${label}: ${summary}` : label}
      options={all}
      selected={selected}
      onChange={onChange}
    />
  );
}

function List({ groups }: { groups: Group[] }) {
  return (
    <div className="pc-card">
      {groups
        .filter(({ tasks }) => tasks.length)
        .map(({ key, title, tasks }) => (
          <section key={key} aria-label={title}>
            <h2 className="list-group">
              {title} <span className="pc-count">{tasks.length}</span>
            </h2>
            <ul className="pc-list">
              {tasks.map((task) => (
                <TaskRow key={task.key} task={task} />
              ))}
            </ul>
          </section>
        ))}
    </div>
  );
}

function Board({ groups }: { groups: Group[] }) {
  return (
    <div className="board">
      {groups.map(({ key, title, tasks, isReady }) => (
        <section key={key} className="board__col" aria-label={title}>
          <div className="board__head">
            {isReady && <span className="dot" />}
            {title}
            <span className="pc-spacer" />
            <span className="pc-count">{tasks.length}</span>
          </div>
          {tasks.map((task) => (
            <TaskCard key={task.key} task={task} />
          ))}
          {!tasks.length && <div className="small pc-muted board__none">None</div>}
        </section>
      ))}
    </div>
  );
}

const nextStepLabels = { write: 'Write', review: 'Review' };

function TaskCard({ task }: { task: TaskSummary }) {
  return (
    <article className="pc-card tcard">
      <div className="pc-row-flex small tcard__facts">
        <span className="pc-mono pc-muted nw">{task.key}</span>
        {task.rhythm && (
          <span className="pc-muted nw" title={rhythmDescriptions[task.rhythm]}>
            Rhythm: {rhythmLabels[task.rhythm]}
          </span>
        )}
        <span className="pc-spacer" />
        <span className="pc-muted nw">{dueLabel(task.dueOn, task.status === 'done')}</span>
      </div>
      <h3>
        <Link className="cover-link" to={`/tasks/${task.key}`}>
          {task.title}
        </Link>
      </h3>
      {task.description && <p className="small pc-muted clamp">{plainText(task.description)}</p>}
      {task.tags.length > 0 && (
        <div className="chips">
          {task.tags.map((tag) => (
            <TagChip key={tag.name} tag={tag} />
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
