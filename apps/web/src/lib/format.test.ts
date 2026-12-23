import { expect, test } from 'bun:test';
import { dueLabel, splitList, timeAgo } from './format.ts';

test('due dates compare calendar days, not hours', () => {
  const lateEvening = new Date(2026, 11, 23, 23, 50);
  expect(dueLabel('2026-12-23', false, lateEvening)).toBe('due today');
  expect(dueLabel('2026-12-24', false, lateEvening)).toBe('due tomorrow');
  expect(dueLabel('2026-12-27', false, lateEvening)).toBe('due Sun 27 Dec');
  expect(dueLabel('2026-12-21', false, lateEvening)).toBe('overdue · Mon 21 Dec');
  expect(dueLabel('2026-12-21', true, lateEvening)).toBe('due Mon 21 Dec');
  expect(dueLabel(null)).toBe('no due date');
});

test('time since', () => {
  const now = Date.parse('2026-12-23T12:00:00Z');
  expect(['11:59:30', '11:15:00', '02:00:00'].map((t) => timeAgo(`2026-12-23T${t}Z`, now))).toEqual([
    'just now',
    '45m ago',
    '10h ago',
  ]);
  expect(timeAgo('2026-12-22T11:00:00Z', now)).toBe('yesterday');
});

test('comma lists ignore blanks', () => {
  expect(splitList(' a, ,b ,')).toEqual(['a', 'b']);
});
