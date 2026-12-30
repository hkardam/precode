import {
  boardColumnLabels,
  boardColumnSchema,
  dueBucketLabels,
  dueBucketSchema,
  rhythmLabels,
  rhythmSchema,
  statusLabels,
  taskStatusSchema,
  viewConfigSchema,
  type BoardColumn,
  type DueBucket,
  type TaskStatus,
  type TaskSummary,
  type ViewConfig,
} from '@cadence/contracts';
import { isoDay } from '../../lib/format.ts';

export const defaultConfig: ViewConfig = viewConfigSchema.parse({});

/** Everything on the screen lives in the address, so it can be shared and survives a reload. */
export function configFromParams(params: URLSearchParams): ViewConfig {
  const { shape } = viewConfigSchema;
  // Addresses can be edited by hand. Whatever makes no sense is left out.
  const one = <K extends 'people' | 'groupBy' | 'layout'>(key: K, param: string): ViewConfig[K] =>
    (shape[key].safeParse(params.get(param) ?? undefined).data ?? defaultConfig[key]) as ViewConfig[K];
  const many = <K extends 'statuses' | 'tags' | 'assigneeIds' | 'due'>(key: K, param: string): ViewConfig[K] =>
    [...new Set(params.getAll(param))].filter((value) => shape[key].safeParse([value]).success) as ViewConfig[K];
  return {
    people: one('people', 'people'),
    search: params.get('search') ?? '',
    statuses: many('statuses', 'status'),
    tags: many('tags', 'tag'),
    assigneeIds: many('assigneeIds', 'assignee'),
    due: many('due', 'due'),
    groupBy: one('groupBy', 'group'),
    layout: one('layout', 'view'),
  };
}

/** Leaves out what is as usual, to keep addresses short. */
export function paramsFromConfig(config: ViewConfig): URLSearchParams {
  const params = new URLSearchParams();
  const single = { people: config.people, search: config.search, group: config.groupBy, view: config.layout };
  const usual = { people: defaultConfig.people, search: '', group: defaultConfig.groupBy, view: defaultConfig.layout };
  for (const [name, value] of Object.entries(single)) {
    if (value !== usual[name as keyof typeof usual]) params.set(name, value);
  }
  const lists = { status: config.statuses, tag: config.tags, assignee: config.assigneeIds, due: config.due };
  for (const [name, values] of Object.entries(lists)) for (const value of values) params.append(name, value);
  return params;
}

/** The order in which filters were chosen makes no difference. */
export const isSameConfig = (a: ViewConfig, b: ViewConfig) => {
  const key = (config: ViewConfig) =>
    JSON.stringify([...paramsFromConfig({ ...config, search: config.search.trim() })].map((pair) => pair.join('=')).sort());
  return key(a) === key(b);
};

/** Null for finished tasks whose date has passed: they are not overdue. */
export function dueBucketOf({ dueOn, status }: Pick<TaskSummary, 'dueOn' | 'status'>, today = new Date()): DueBucket | null {
  if (!dueOn) return 'none';
  const inDays = (days: number) => isoDay(new Date(today.getFullYear(), today.getMonth(), today.getDate() + days));
  if (dueOn < inDays(0)) return status === 'done' ? null : 'overdue';
  if (dueOn === inDays(0)) return 'today';
  return dueOn <= inDays(7) ? 'week' : 'later';
}

/** The server already took care of the search and of "assigned to me" and the like. */
export function matches(task: TaskSummary, config: ViewConfig, today = new Date()): boolean {
  const bucket = dueBucketOf(task, today);
  return (
    (!config.statuses.length || config.statuses.includes(task.status)) &&
    (!config.tags.length || task.tags.some(({ name }) => config.tags.includes(name))) &&
    (!config.assigneeIds.length || config.assigneeIds.includes(task.assignee.id)) &&
    (!config.due.length || (bucket !== null && config.due.includes(bucket)))
  );
}

export interface Group {
  key: string;
  title: string;
  tasks: TaskSummary[];
  isReady?: boolean;
  /** Tags only. */
  color?: string;
  /** Where a task dropped here goes. Only while grouped by status. */
  column?: BoardColumn;
}

const statusColumns = boardColumnSchema.options.map((column) => ({
  column,
  title: boardColumnLabels[column],
  statuses: (column === 'draft' ? ['draft', 'changes'] : [column]) as TaskStatus[],
}));

/** The board's columns, or the list's parts. Filtered-out statuses and dates get none. */
export function groupTasks(tasks: TaskSummary[], config: ViewConfig, today = new Date()): Group[] {
  switch (config.groupBy) {
    case 'assignee':
      return groupByRef(tasks, (task) => task.assignee);
    case 'reviewer':
      return groupByRef(tasks, (task) => task.reviewer);
    case 'project':
      return groupByRef(tasks, (task) => task.project);
    case 'tag':
      return groupByTag(tasks, config);
    case 'rhythm':
      return [
        ...rhythmSchema.options.map((rhythm) => ({
          key: rhythm,
          title: rhythmLabels[rhythm],
          tasks: tasks.filter((task) => task.rhythm === rhythm),
        })),
        ...rest('No rhythm', tasks.filter((task) => task.rhythm === null)),
      ];
    case 'due':
      return groupByDue(tasks, config, today);
    case 'status':
      return groupByStatus(tasks, config);
  }
}

/** A last group for what fits no other. Only there when it is needed. */
const rest = (title: string, tasks: TaskSummary[]): Group[] => (tasks.length ? [{ key: 'rest', title, tasks }] : []);

function groupByRef(tasks: TaskSummary[], refOf: (task: TaskSummary) => { id: string; name: string }): Group[] {
  const refs = new Map(tasks.map((task) => [refOf(task).id, refOf(task).name]));
  return [...refs]
    .map(([id, name]) => ({ key: id, title: name, tasks: tasks.filter((task) => refOf(task).id === id) }))
    .toSorted((a, b) => a.title.localeCompare(b.title));
}

/** A task with several tags is in the group of each. With a filter on tags, only those get a group. */
function groupByTag(tasks: TaskSummary[], config: ViewConfig): Group[] {
  const tags = new Map(tasks.flatMap((task) => task.tags).map((tag) => [tag.name, tag]));
  return [
    ...[...tags.values()]
      .filter(({ name }) => !config.tags.length || config.tags.includes(name))
      .toSorted((a, b) => a.name.localeCompare(b.name))
      .map(({ name, color }) => ({
        key: `tag:${name}`,
        title: name,
        color,
        tasks: tasks.filter((task) => task.tags.some((tag) => tag.name === name)),
      })),
    ...rest('No tags', tasks.filter((task) => !task.tags.length)),
  ];
}

function groupByDue(tasks: TaskSummary[], config: ViewConfig, today: Date): Group[] {
  const inBucket = (bucket: DueBucket | null) => tasks.filter((task) => dueBucketOf(task, today) === bucket);
  return [
    ...dueBucketSchema.options
      .filter((bucket) => !config.due.length || config.due.includes(bucket))
      .map((bucket) => ({ key: bucket, title: dueBucketLabels[bucket], tasks: inBucket(bucket) })),
    ...rest('Finished earlier', inBucket(null)),
  ];
}

function groupByStatus(tasks: TaskSummary[], config: ViewConfig): Group[] {
  return statusColumns
    .filter(({ statuses }) => !config.statuses.length || statuses.some((status) => config.statuses.includes(status)))
    .map(({ column, title, statuses }) => ({
      key: title,
      title,
      tasks: tasks.filter(({ status }) => statuses.includes(status)),
      isReady: column === 'approved',
      column,
    }));
}

export const statusOptions = taskStatusSchema.options.map((value) => ({ value, label: statusLabels[value] }));
export const dueOptions = dueBucketSchema.options.map((value) => ({ value, label: dueBucketLabels[value] }));
