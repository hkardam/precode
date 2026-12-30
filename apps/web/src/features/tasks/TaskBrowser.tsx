import {
  groupByLabels,
  groupBySchema,
  moveBlockLabels,
  plainText,
  rhythmDescriptions,
  rhythmLabels,
  type BoardColumn,
  type Project,
  type TaskFilter,
  type TaskSummary,
  type ViewConfig,
} from '@cadence/contracts';
import { Avatar, Button, EmptyState, Icon, Picker, Segmented, type PickerOption } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type DragEvent } from 'react';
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
import { useMoveTask } from './useMoveTask.ts';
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

  const move = useMoveTask();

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
            {groupBySchema.options
              // One project is a single group.
              .filter((value) => value !== 'project' || !project || config.groupBy === 'project')
              .map((value) => (
                <option key={value} value={value}>
                  Group by {groupByLabels[value]}
                </option>
              ))}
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
          return config.layout === 'list' ? (
            <List groups={groups} scope={`${project?.id ?? 'all'}:${config.groupBy}`} />
          ) : (
            <Board groups={groups} onDrop={(task, to) => move.mutate({ task, to })} />
          );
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

/** Which groups are closed. Kept until the page is reloaded, so opening a task and coming back changes nothing. */
const closedGroups = new Set<string>();

/** The scope keeps the groups of different projects and groupings apart. */
function List({ groups, scope }: { groups: Group[]; scope: string }) {
  return (
    <div className="pc-card">
      {groups
        .filter(({ tasks }) => tasks.length)
        .map(({ key, title, tasks, color }) => {
          const id = `${scope}:${key}`;
          return (
            <details
              key={id}
              className="list-part"
              open={!closedGroups.has(id)}
              onToggle={(event) => {
                if (event.currentTarget.open) closedGroups.delete(id);
                else closedGroups.add(id);
              }}
            >
              <summary>
                <Icon name="down" />
                {color && <TagDot color={color} />}
                <h2 className="list-group">{title}</h2>
                <span className="pc-count">{tasks.length}</span>
              </summary>
              <ul className="pc-list">
                {tasks.map((task) => (
                  <TaskRow key={task.key} task={task} />
                ))}
              </ul>
            </details>
          );
        })}
    </div>
  );
}

interface BoardProps {
  groups: Group[];
  onDrop: (task: TaskSummary, to: BoardColumn) => void;
}

/** Grouped by status, cards can be dragged to another column. */
function Board({ groups, onDrop }: BoardProps) {
  const [dragged, setDragged] = useState<TaskSummary | null>(null);
  const [over, setOver] = useState<BoardColumn | null>(null);
  const stop = () => {
    setDragged(null);
    setOver(null);
  };

  function dropProps({ column, tasks }: Group) {
    if (!dragged || !column || dragged.blockedMoves[column]) return {};
    if (tasks.some(({ key }) => key === dragged.key)) return {};
    return {
      onDragOver: (event: DragEvent) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        if (over !== column) setOver(column);
      },
      onDragLeave: (event: DragEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(null);
      },
      onDrop: (event: DragEvent) => {
        event.preventDefault();
        // The card goes to another column, and then never hears that the drag has ended.
        stop();
        onDrop(dragged, column);
      },
    };
  }

  return (
    <div className="board">
      {groups.map((group) => {
        const { key, title, tasks, isReady, color, column } = group;
        const block = dragged && column && dragged.blockedMoves[column];
        const look = block ? ' board__col--blocked' : column && over === column ? ' board__col--over' : '';
        return (
          <section key={key} className={`board__col${look}`} aria-label={title} {...dropProps(group)}>
            <div className="board__head">
              {color && <TagDot color={color} />}
              {isReady && <span className="dot" />}
              {title}
              <span className="pc-spacer" />
              <span className="pc-count">{tasks.length}</span>
            </div>
            {block && <div className="small board__block">{moveBlockLabels[block]}</div>}
            {tasks.map((task) => (
              <TaskCard
                key={task.key}
                task={task}
                isDragged={dragged?.key === task.key}
                onDrag={column && !task.blockedMoves[column] ? setDragged : undefined}
                onDragEnd={stop}
              />
            ))}
            {!tasks.length && <div className="small pc-muted board__none">None</div>}
          </section>
        );
      })}
    </div>
  );
}

const nextStepLabels = { write: 'Write', review: 'Review' };

interface TaskCardProps {
  task: TaskSummary;
  isDragged: boolean;
  /** Without it, the card stays where it is. */
  onDrag: ((task: TaskSummary) => void) | undefined;
  onDragEnd: () => void;
}

function TaskCard({ task, isDragged, onDrag, onDragEnd }: TaskCardProps) {
  return (
    <article
      className={isDragged ? 'pc-card tcard tcard--dragged' : 'pc-card tcard'}
      draggable={onDrag !== undefined}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', task.key);
        // Browsers give up the drag when the page changes while it starts.
        setTimeout(() => onDrag?.(task));
      }}
      onDragEnd={onDragEnd}
    >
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
        <Link className="cover-link" draggable={false} to={`/tasks/${task.key}`}>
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
