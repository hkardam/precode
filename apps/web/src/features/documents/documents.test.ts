import { expect, test } from 'bun:test';
import { splitFrontMatter } from './front-matter.ts';
import { folderChoices, folderPath } from './tree.ts';

test('front matter is only taken from the very start', () => {
  expect(splitFrontMatter('---\ntitle: A\n---\n# Hi')).toEqual({ settings: 'title: A', body: '# Hi' });
  expect(splitFrontMatter('---\r\na: 1\r\n---\r\nHi')).toEqual({ settings: 'a: 1', body: 'Hi' });
  for (const text of ['# Hi\n---\na: 1\n---\n', '---\nnever closed', '']) {
    expect(splitFrontMatter(text)).toEqual({ settings: null, body: text });
  }
});

test('folders know their path', () => {
  const folders = [
    { id: 'b', name: 'API', parentId: 'a' },
    { id: 'a', name: 'Specs', parentId: null },
  ];
  expect(folderPath(folders, 'b').map(({ name }) => name)).toEqual(['Specs', 'API']);
  expect(folderPath(folders, null)).toEqual([]);
  expect(folderChoices(folders).map(({ label }) => label)).toEqual(['Specs', 'Specs / API']);
});
