import { expect, test } from 'bun:test';
import { findTaskKey, taskNumberOf } from './task-key.ts';

test('finds a task key in branch names and titles', () => {
  expect(findTaskKey('cad-147-delivery-otp-check')).toBe('CAD-147');
  expect(findTaskKey('feature/CAD-9')).toBe('CAD-9');
  expect(findTaskKey('Add OTP check (cad-12), part 2')).toBe('CAD-12');
  for (const text of ['main', 'cascad-12', 'cad-', 'cad-12b', 'cad-1234567890']) expect(findTaskKey(text)).toBeNull();
});

test('reads only exact keys', () => {
  expect(taskNumberOf('cad-147')).toBe(147);
  for (const key of ['CAD-147-otp', '147', "CAD-1' or 1=1"]) expect(taskNumberOf(key)).toBeNull();
});
