import { expect, test } from 'bun:test';
import { createChanges, toMessages } from './changes.ts';

const shape = (id: string, version = 1, isDeleted = false) => ({ id, version, versionNonce: 1, isDeleted });
const ids = (shapes: { id: string }[]) => shapes.map(({ id }) => id);

test('only sends what the server doesn’t have', () => {
  const changes = createChanges();
  changes.reset([shape('a'), shape('b')]);
  const scene = [shape('a'), shape('b', 2), shape('c'), shape('d', 3, true)];
  expect(ids(changes.pending(scene))).toEqual(['b', 'c']);
  changes.received(changes.pending(scene));
  expect(changes.pending(scene)).toEqual([]);
  // Deleting a shape the server knows is a change.
  expect(ids(changes.pending([shape('c', 2, true)]))).toEqual(['c']);
});

test('after reconnecting, sends again what the server lost', () => {
  const changes = createChanges();
  changes.received([shape('a'), shape('b', 4)]);
  changes.reset([shape('b', 3)]);
  expect(ids(changes.pending([shape('a'), shape('b', 4)]))).toEqual(['a', 'b']);
});

test('notices shapes that vanish without being deleted, once', () => {
  const changes = createChanges();
  changes.reset([shape('a'), shape('b')]);
  expect(changes.lost([shape('a'), shape('b'), shape('mine')])).toBe(false);
  expect(changes.lost([shape('a'), shape('b', 2, true)])).toBe(false);
  expect(changes.lost([shape('a')])).toBe(true);
  expect(changes.lost([shape('a')])).toBe(false);
});

test('splits large changes, and leaves out a shape no message can hold', () => {
  const text = (length: number) => ({ text: 'x'.repeat(length) });
  const { messages, tooLarge } = toMessages([text(600_000), text(600_000), text(2_000_000), text(10)]);
  expect(tooLarge).toBe(1);
  expect(messages.map((message) => JSON.parse(message).elements.length)).toEqual([1, 2]);
  expect(toMessages([])).toEqual({ messages: [], tooLarge: 0 });
});
