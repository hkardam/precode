import { describe, expect, test } from 'bun:test';
import { createDocumentSchema, createFolderSchema, documentTypeOf, maxDocumentBytes } from './documents.ts';

describe('documentTypeOf', () => {
  test('goes by the ending of the name', () => {
    expect(documentTypeOf('notes.md')).toBe('md');
    expect(documentTypeOf('index.v2.HTML')).toBe('html');
    expect(['photo.png', 'README', '.json', 'md', 'a.md.exe'].map(documentTypeOf)).toEqual([null, null, null, null, null]);
  });
});

describe('createDocumentSchema', () => {
  const accepts = (input: object) => createDocumentSchema.safeParse(input).success;

  test('refuses names that are paths or have another type', () => {
    expect(accepts({ name: ' API spec.md ' })).toBe(true);
    for (const name of ['../a.md', 'a\\b.md', 'a\nb.md', 'setup.exe', '']) expect(accepts({ name })).toBe(false);
    for (const name of ['..', '.', 'a/b', '  ']) expect(createFolderSchema.safeParse({ name }).success).toBe(false);
  });

  test('counts bytes, and refuses binary content', () => {
    expect(accepts({ name: 'a.txt', content: 'a'.repeat(maxDocumentBytes) })).toBe(true);
    expect(accepts({ name: 'a.txt', content: 'é'.repeat(maxDocumentBytes / 2 + 1) })).toBe(false);
    expect(accepts({ name: 'a.txt', content: 'a\0b' })).toBe(false);
  });
});
