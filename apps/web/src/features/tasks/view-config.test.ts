import { expect, test } from 'bun:test';
import type { TaskSummary } from '@cadence/contracts';
import { configFromParams, defaultConfig, dueBucketOf, groupTasks, isSameConfig, matches, paramsFromConfig } from './view-config.ts';

const today = new Date(2026, 11, 29, 23, 50);
const ann = '7d1f5a52-6a0c-4c0e-9d0e-0a4b6a3c1f01';
const bob = '7d1f5a52-6a0c-4c0e-9d0e-0a4b6a3c1f02';
const task = (more: Partial<TaskSummary>) =>
  ({ status: 'open', dueOn: null, tags: [], assignee: { id: ann, name: 'Ann' }, ...more }) as TaskSummary;

test('a view survives the trip through the address, and the usual one leaves it empty', () => {
  const config = {
    ...defaultConfig,
    search: 'map & co',
    statuses: ['open', 'draft'] as const,
    tags: ['a, b', 'ü&x'],
    assigneeIds: [ann],
    due: ['none'] as const,
    groupBy: 'due' as const,
    layout: 'list' as const,
  };
  const mutable = { ...config, statuses: [...config.statuses], due: [...config.due] };
  expect(configFromParams(new URLSearchParams(paramsFromConfig(mutable).toString()))).toEqual(mutable);
  expect(paramsFromConfig(defaultConfig).toString()).toBe('');
});

test('nonsense in the address is ignored', () => {
  expect(configFromParams(new URLSearchParams('status=nope&status=done&assignee=1&group=x&view=x&people=x&due='))).toEqual({
    ...defaultConfig,
    statuses: ['done'],
  });
});

test('the order of filters does not count as a change', () => {
  const a = { ...defaultConfig, tags: ['x', 'y'] };
  expect(isSameConfig(a, { ...a, tags: ['y', 'x'] })).toBe(true);
  expect(isSameConfig(a, { ...a, tags: ['x'] })).toBe(false);
});

test('due dates are compared as calendar days', () => {
  const bucket = (dueOn: string | null, status: TaskSummary['status'] = 'open') => dueBucketOf({ dueOn, status }, today);
  expect(['2026-12-28', '2026-12-29', '2026-12-30', '2027-01-05', '2027-01-06', null].map((day) => bucket(day))).toEqual([
    'overdue', 'today', 'week', 'week', 'later', 'none',
  ]);
  expect(bucket('2026-12-28', 'done')).toBeNull();
});

test('a task has to match every filter, by any of its values', () => {
  const tags = [{ name: 'bug', color: '#000000' }];
  const config = { ...defaultConfig, tags: ['bug', 'ui'], assigneeIds: [ann] };
  expect(matches(task({ tags }), config, today)).toBe(true);
  expect(matches(task({}), config, today)).toBe(false);
  expect(matches(task({ tags, assignee: { id: bob, name: 'Bob' } }), config, today)).toBe(false);
});

test('groups by status, person or date', () => {
  const all = [task({ status: 'changes' }), task({ assignee: { id: bob, name: 'Bob' }, dueOn: '2026-12-01', status: 'done' })];
  const titles = (more: object) => groupTasks(all, { ...defaultConfig, ...more }, today).map((g) => [g.title, g.tasks.length]);
  expect(titles({ statuses: ['draft', 'done'] })).toEqual([['Solution draft', 1], ['Done', 1]]);
  expect(titles({ groupBy: 'assignee' })).toEqual([['Ann', 1], ['Bob', 1]]);
  expect(titles({ groupBy: 'due', due: ['none'] })).toEqual([['No due date', 1], ['Finished earlier', 1]]);
});
