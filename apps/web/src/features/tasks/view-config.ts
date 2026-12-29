import {
  dueBucketLabels,
  dueBucketSchema,
  statusLabels,
  taskStatusSchema,
  viewConfigSchema,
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
}

const statusColumns: { title: string; statuses: TaskStatus[] }[] = [
  { title: 'Open', statuses: ['open'] },
  { title: 'Solution draft', statuses: ['draft', 'changes'] },
  { title: 'In review', statuses: ['submitted'] },
  { title: 'Ready for agents', statuses: ['approved'] },
  { title: 'In progress', statuses: ['in_progress'] },
  { title: 'Done', statuses: ['done'] },
];

/** The board's columns, or the list's parts. Filtered-out statuses and dates get none. */
export function groupTasks(tasks: TaskSummary[], config: ViewConfig, today = new Date()): Group[] {
  if (config.groupBy === 'assignee') {
    const people = new Map(tasks.map(({ assignee }) => [assignee.id, assignee.name]));
    return [...people]
      .map(([id, name]) => ({ key: id, title: name, tasks: tasks.filter((task) => task.assignee.id === id) }))
      .toSorted((a, b) => a.title.localeCompare(b.title));
  }
  if (config.groupBy === 'due') {
    const inBucket = (bucket: DueBucket | null) => tasks.filter((task) => dueBucketOf(task, today) === bucket);
    const finished = inBucket(null);
    return [
      ...dueBucketSchema.options
        .filter((bucket) => !config.due.length || config.due.includes(bucket))
        .map((bucket) => ({ key: bucket, title: dueBucketLabels[bucket], tasks: inBucket(bucket) })),
      ...(finished.length ? [{ key: 'finished', title: 'Finished earlier', tasks: finished }] : []),
    ];
  }
  return statusColumns
    .filter(({ statuses }) => !config.statuses.length || statuses.some((status) => config.statuses.includes(status)))
    .map(({ title, statuses }) => ({
      key: title,
      title,
      tasks: tasks.filter(({ status }) => statuses.includes(status)),
      isReady: statuses.includes('approved'),
    }));
}

export const statusOptions = taskStatusSchema.options.map((value) => ({ value, label: statusLabels[value] }));
export const dueOptions = dueBucketSchema.options.map((value) => ({ value, label: dueBucketLabels[value] }));
