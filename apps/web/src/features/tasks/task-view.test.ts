import type { TaskDetail } from '@cadence/contracts';
import { expect, test } from 'bun:test';
import { reviewItems } from './review-items.ts';
import { parseTaskView } from './task-view.ts';

test('stored view options survive damage and missing names', () => {
  const defaults = parseTaskView(null);
  expect(defaults).toEqual({ isPinned: true, isSplit: false, repeatsNotes: false, hasLog: true });
  for (const bad of ['{', '3', 'null', '[]', '{"isSplit":"yes"}']) expect(parseTaskView(bad)).toEqual(defaults);
  expect(parseTaskView('{"isSplit":true,"old":true}')).toEqual({ ...defaults, isSplit: true });
});

const at = (minute: number) => `2026-12-28T10:0${minute}:00.000Z`;
const comment = (id: string, kind: string, minute: number, resolvedAt: string | null = null) => ({
  id,
  kind,
  resolvedAt,
  createdAt: at(minute),
});
const note = (id: string, sectionId: string, minute: number, resolved: string | null = null) => ({
  id,
  sectionId,
  resolved,
  createdAt: at(minute),
});

test('open items follow the solution, after the change requests', () => {
  const task = {
    sections: [{ id: 'a' }, { id: 'b' }],
    comments: [
      comment('chat', 'comment', 0),
      comment('first', 'change_request', 1, at(4)),
      comment('second', 'change_request', 5),
    ],
    notes: [note('gone', 'removed', 1), note('on b', 'b', 1), note('on a', 'a', 2), note('done', 'a', 0, 'resolved')],
  } as unknown as TaskDetail;
  const names = (items: ReturnType<typeof reviewItems>['open']) =>
    items.map((item) => ('note' in item ? item.note.id : item.request.id));
  const { open, closed } = reviewItems(task);
  expect(names(open)).toEqual(['second', 'on a', 'on b', 'gone']);
  expect(names(closed)).toEqual(['first', 'done']);
});
