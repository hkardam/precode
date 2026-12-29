import { searchOptions } from './Picker.tsx';
import { describe, expect, test } from 'bun:test';
import { layoutDiagram, parseDiagram } from './diagram-layout.ts';
import { initialsOf } from './primitives.tsx';

describe('diagrams', () => {
  test('reads chains, key steps and blank lines', () => {
    const { nodes, edges, highlighted } = parseDiagram('*client -> api -> store\n\n -> \napi -> queue');
    expect(nodes).toEqual(['client', 'api', 'store', 'queue']);
    expect(edges).toEqual([
      ['client', 'api'],
      ['api', 'store'],
      ['api', 'queue'],
    ]);
    expect([...highlighted]).toEqual(['client']);
  });

  test('lays out loops and self-references without hanging or overlapping', () => {
    for (const source of ['a -> b\nb -> a', 'a -> a', 'start -> a\na -> b -> c -> a', 'x -> y\np -> q -> p', 'alone']) {
      const layout = layoutDiagram(parseDiagram(source));
      const places = layout.boxes.map((box) => `${box.x},${box.y}`);
      expect(new Set(places).size).toBe(places.length);
      expect(layout.boxes.every((box) => Number.isFinite(box.x) && Number.isFinite(box.y))).toBe(true);
    }
  });
});

test('initials', () => {
  expect(['Aarav K.', 'Neha', 'Mary Ann Lee', '  '].map(initialsOf)).toEqual(['AK', 'N', 'ML', '']);
});

test('a picker lists what starts with the search first', () => {
  const options = ['debug', 'Bug', 'ui'].map((label) => ({ label }));
  expect(searchOptions(options, ' bu ').map(({ label }) => label)).toEqual(['Bug', 'debug']);
  expect(searchOptions(options, '')).toHaveLength(3);
});
