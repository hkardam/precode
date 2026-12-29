import { describe, expect, test } from 'bun:test';
import { taskStatusSchema, type ProjectRole, type TaskPermissions, type TaskStatus } from '@cadence/contracts';
import { branchName } from './branch.ts';
import { permissionsFor, type TaskFacts } from './policy.ts';

const person = (id: string, role: ProjectRole) => ({ id, name: id, email: `${id}@cadence.test`, role });
const task = (status: TaskStatus, changes: Partial<TaskFacts> = {}): TaskFacts => ({
  status,
  creatorId: 'creator',
  assigneeId: 'author',
  reviewerId: 'reviewer',
  submittedById: status === 'open' || status === 'draft' ? null : 'author',
  rhythm: 'review',
  isCadenceOn: true,
  ...changes,
});
const statusesWhere = (permission: keyof TaskPermissions, id: string, role: ProjectRole) =>
  taskStatusSchema.options.filter((status) => permissionsFor(task(status), person(id, role))[permission]);

describe('permissions', () => {
  test('the assignee writes until they submit, and again when changes are requested', () => {
    expect(statusesWhere('editSolution', 'author', 'developer')).toEqual(['open', 'draft', 'changes']);
    expect(statusesWhere('editSolution', 'reviewer', 'reviewer')).toEqual([]);
  });

  test('reviewers review the tasks meant for them, maintainers any task, and only once submitted', () => {
    expect(statusesWhere('review', 'reviewer', 'reviewer')).toEqual(['submitted']);
    expect(statusesWhere('review', 'creator', 'reviewer')).toEqual(['submitted']);
    expect(statusesWhere('review', 'someone', 'reviewer')).toEqual([]);
    expect(statusesWhere('review', 'someone', 'maintainer')).toEqual(['submitted']);
    expect(statusesWhere('review', 'creator', 'developer')).toEqual([]);
  });

  test('nobody can approve their own work, even as a maintainer or after reassigning it', () => {
    const own = task('submitted', { reviewerId: 'author' });
    expect(permissionsFor(own, person('author', 'maintainer')).review).toBe(false);
    const reassigned = task('submitted', { assigneeId: 'other', reviewerId: 'author' });
    expect(permissionsFor(reassigned, person('author', 'maintainer')).review).toBe(false);
  });

  test('the rhythm decides when the assignee may start, but only while Cadence is on', () => {
    const startsIn = (changes: Partial<TaskFacts>) =>
      taskStatusSchema.options.filter(
        (status) => permissionsFor(task(status, changes), person('author', 'developer')).start,
      );
    expect(startsIn({ rhythm: 'free' })).toEqual(['open', 'draft', 'submitted', 'changes', 'approved']);
    expect(startsIn({ rhythm: 'plan' })).toEqual(['submitted', 'approved']);
    expect(startsIn({ rhythm: 'review' })).toEqual(['approved']);
    expect(startsIn({ rhythm: 'free', isCadenceOn: false })).toEqual(['approved']);
  });

  test('the creator and maintainers set the rhythm until work starts', () => {
    const beforeWork: TaskStatus[] = ['open', 'draft', 'submitted', 'changes', 'approved'];
    expect(statusesWhere('setRhythm', 'creator', 'developer')).toEqual(beforeWork);
    expect(statusesWhere('setRhythm', 'someone', 'maintainer')).toEqual(beforeWork);
    expect(statusesWhere('setRhythm', 'author', 'developer')).toEqual([]);
    expect(statusesWhere('setRhythm', 'reviewer', 'reviewer')).toEqual([]);
  });

  test('guests can only comment', () => {
    for (const status of taskStatusSchema.options) {
      const allowed = Object.entries(permissionsFor(task(status), person('author', 'guest')))
        .filter(([, can]) => can)
        .map(([name]) => name);
      expect(allowed).toEqual(['comment']);
    }
  });
});

test('branch names use the key and the first three meaningful words', () => {
  expect(branchName('CAD-147', 'Delivery OTP check at the doorstep')).toBe('cad-147-delivery-otp-check');
  expect(branchName('CAD-9', 'संपर्क')).toBe('cad-9');
});
