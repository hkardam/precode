import { afterEach, beforeEach, expect, test } from 'bun:test';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createItem, fileVersion, listFolder, readTextFile, renameItem, resolveInside, saveTextFile } from './files.ts';

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'cadence-files-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('stays inside the open folder', async () => {
  for (const path of ['..', '../x', 'a/../../x', '/etc/passwd']) {
    expect(() => resolveInside(root, path)).toThrow('outside the open folder');
  }
  expect(resolveInside(root, '..name')).toBe(join(root, '..name'));
  expect(renameItem(root, '', 'x')).rejects.toThrow('Type a name');
});

test('lists folders first, in natural order, without .git', async () => {
  for (const folder of ['.git', 'src', 'docs']) mkdirSync(join(root, folder));
  for (const file of ['b10.ts', 'b9.ts', 'A.ts']) writeFileSync(join(root, file), '');
  symlinkSync(join(root, 'src'), join(root, 'link'));
  symlinkSync(join(root, 'nowhere'), join(root, 'z-broken'));
  const entries = await listFolder(root, '');
  expect(entries.map((entry) => entry.name)).toEqual(['docs', 'link', 'src', 'A.ts', 'b9.ts', 'b10.ts', 'z-broken']);
  expect(entries.filter((entry) => entry.isFolder)).toHaveLength(3);
});

test('saves only over the version that was read', async () => {
  const path = join(root, 'run.sh');
  writeFileSync(path, '\uFEFFone\r\n');
  chmodSync(path, 0o755);
  const { text, version } = await readTextFile(root, 'run.sh');
  expect(text).toBe('\uFEFFone\r\n');
  const saved = await saveTextFile(root, 'run.sh', 'two', version);
  expect(saved).toBe(await fileVersion(root, 'run.sh'));
  if (process.platform !== 'win32') expect(statSync(path).mode & 0o777).toBe(0o755);

  writeFileSync(path, 'by someone else');
  expect(await saveTextFile(root, 'run.sh', 'three', saved)).toBeNull();
  expect(readFileSync(path, 'utf8')).toBe('by someone else');
});

test('puts back a file that was deleted, but never replaces a new one', async () => {
  expect(await saveTextFile(root, 'gone.txt', 'text', null)).not.toBeNull();
  expect(await saveTextFile(root, 'gone.txt', 'other', null)).toBeNull();
});

test('refuses files that are not text', async () => {
  writeFileSync(join(root, 'logo.png'), new Uint8Array([137, 80, 0, 1]));
  writeFileSync(join(root, 'latin.txt'), new Uint8Array([99, 97, 102, 233]));
  expect(readTextFile(root, 'logo.png')).rejects.toThrow('not a text file');
  expect(readTextFile(root, 'latin.txt')).rejects.toThrow('not UTF-8');
});

test('never overwrites when creating or renaming', async () => {
  await createItem(root, 'docs/new/a.md', 'file');
  await createItem(root, 'b.md', 'file');
  expect(createItem(root, 'b.md', 'folder')).rejects.toThrow('already exists');
  expect(renameItem(root, 'b.md', 'docs/new/a.md')).rejects.toThrow('already exists');
  await renameItem(root, 'b.md', 'docs/c.md');
  expect((await listFolder(root, 'docs')).map((entry) => entry.name)).toEqual(['new', 'c.md']);
});
