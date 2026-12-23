import { describe, expect, test } from 'bun:test';
import { taskStatusSchema, type Role, type TaskPermissions, type TaskStatus } from '@cadence/contracts';
import { branchName } from './branch.ts';
import { permissionsFor, type TaskFacts } from './policy.ts';

const person = (id: string, role: Role) => ({ id, name: id, email: `${id}@cadence.test`, role });
const task = (status: TaskStatus, changes: Partial<TaskFacts> = {}): TaskFacts => ({
  status,
  creatorId: 'creator',
  assigneeId: 'author',
  reviewerId: 'reviewer',
  submittedById: status === 'open' || status === 'draft' ? null : 'author',
  ...changes,
});
const statusesWhere = (permission: keyof TaskPermissions, id: string, role: Role) =>
  taskStatusSchema.options.filter((status) => permissionsFor(task(status), person(id, role))[permission]);

describe('permissions', () => {
  test('the assignee writes until they submit, and again when changes are requested', () => {
    expect(statusesWhere('editSolution', 'author', 'developer')).toEqual(['open', 'draft', 'changes']);
    expect(statusesWhere('editSolution', 'reviewer', 'lead')).toEqual([]);
  });

  test('only the reviewer or a lead who created the task can review, and only once it is submitted', () => {
    expect(statusesWhere('review', 'reviewer', 'lead')).toEqual(['submitted']);
    expect(statusesWhere('review', 'creator', 'admin')).toEqual(['submitted']);
    expect(statusesWhere('review', 'creator', 'developer')).toEqual([]);
    expect(statusesWhere('review', 'someone', 'admin')).toEqual([]);
  });

  test('nobody can approve their own work, even as an admin or after reassigning it', () => {
    const own = task('submitted', { reviewerId: 'author' });
    expect(permissionsFor(own, person('author', 'admin')).review).toBe(false);
    const reassigned = task('submitted', { assigneeId: 'other', reviewerId: 'author' });
    expect(permissionsFor(reassigned, person('author', 'admin')).review).toBe(false);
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
