import { describe, expect, test } from 'bun:test';
import { createSection, isSectionEmpty, sectionsSchema, sectionText, withSectionText, type Section } from './sections.ts';

const checklist: Section = {
  id: 'c',
  title: 'Acceptance',
  type: 'checklist',
  items: [
    { id: '1', text: 'Sends the SMS', done: true },
    { id: '2', text: 'Locks after three tries', done: false },
  ],
};

describe('withSectionText', () => {
  test('keeps ids and ticks for checklist items that did not change', () => {
    const next = withSectionText(checklist, 'Locks after five tries\n\n  Sends the SMS  ');
    if (next.type !== 'checklist') throw new Error('type changed');
    expect(next.items.map((i) => [i.text, i.done])).toEqual([
      ['Locks after five tries', false],
      ['Sends the SMS', true],
    ]);
    expect(next.items[1]?.id).toBe('1');
  });

  test('does not reuse one item for two identical lines', () => {
    const next = withSectionText(checklist, 'Sends the SMS\nSends the SMS');
    if (next.type !== 'checklist') throw new Error('type changed');
    expect(next.items.map((i) => i.done)).toEqual([true, false]);
    expect(sectionsSchema.safeParse([next]).success).toBe(true);
  });

  test('replaces the body of other sections', () => {
    expect(sectionText(withSectionText({ ...createSection('text'), id: 't' }, 'New'))).toBe('New');
  });
});

test('new sections of every type are valid and empty', () => {
  const sections = (['text', 'checklist', 'callout', 'code', 'diagram'] as const).map(createSection);
  expect(sectionsSchema.safeParse(sections).success).toBe(true);
  expect(sections.every(isSectionEmpty)).toBe(true);
});

test('duplicate section ids are rejected', () => {
  expect(sectionsSchema.safeParse([checklist, checklist]).success).toBe(false);
});
