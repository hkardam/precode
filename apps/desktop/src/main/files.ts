import { lstat, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path';
import { decodeText } from '@cadence/workspace';
import type { Entry, FileContent } from '../shared/api.ts';

const maxSize = 5 * 1024 * 1024;

const isMissing = (error: unknown) => ['ENOENT', 'ENOTDIR'].includes((error as NodeJS.ErrnoException).code ?? '');
const orNull = (error: unknown) => {
  if (isMissing(error)) return null;
  throw error;
};

/** The full path. Throws for anything outside the folder. */
export function resolveInside(root: string, path: string): string {
  const full = resolve(root, path);
  const inside = relative(root, full);
  if (inside === '..' || inside.startsWith(`..${sep}`) || isAbsolute(inside)) {
    throw new Error(`${path} is outside the open folder.`);
  }
  return full;
}

/** Like resolveInside, but not for the open folder itself. */
export function resolveItem(root: string, path: string): string {
  const full = resolveInside(root, path);
  if (full === resolve(root)) throw new Error('Type a name.');
  return full;
}

const byName = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

/** Folders first. Git's own folder is left out. */
export async function listFolder(root: string, path: string): Promise<Entry[]> {
  const folder = resolveInside(root, path);
  const entries = await Promise.all(
    (await readdir(folder, { withFileTypes: true }))
      .filter((entry) => entry.name !== '.git')
      .map(async (entry) => ({
        name: entry.name,
        isFolder: entry.isSymbolicLink()
          ? await stat(resolve(folder, entry.name)).then((stats) => stats.isDirectory(), () => false)
          : entry.isDirectory(),
      })),
  );
  return entries.sort((a, b) => Number(b.isFolder) - Number(a.isFolder) || byName.compare(a.name, b.name));
}

export async function fileVersion(root: string, path: string): Promise<string | null> {
  const stats = await stat(resolveItem(root, path)).catch(orNull);
  return stats && `${stats.mtimeMs}-${stats.size}`;
}

export async function readTextFile(root: string, path: string): Promise<FileContent> {
  const full = resolveItem(root, path);
  const stats = await stat(full);
  if (!stats.isFile()) throw new Error('This is not a file.');
  if (stats.size > maxSize) throw new Error('This file is larger than 5 MB, which is too large to open here.');
  // Read after the version, so a change in between is noticed later instead of missed.
  const text = decodeText(await readFile(full));
  if (text === null) throw new Error('This is not a text file, or its encoding is not UTF-8.');
  return { text, version: `${stats.mtimeMs}-${stats.size}` };
}

/** Writes into the same file, so its permissions stay and a link keeps pointing to it. */
export async function saveTextFile(root: string, path: string, text: string, version: string | null): Promise<string | null> {
  if ((await fileVersion(root, path)) !== version) return null;
  await writeFile(resolveItem(root, path), text);
  return fileVersion(root, path);
}

/** Also makes the folders in between, as for "docs/new/file.md". */
export async function createItem(root: string, path: string, kind: 'file' | 'folder'): Promise<void> {
  const full = resolveItem(root, path);
  if (await lstat(full).catch(orNull)) throw new Error(`${path} already exists.`);
  await mkdir(kind === 'folder' ? full : dirname(full), { recursive: true });
  if (kind === 'file') await writeFile(full, '', { flag: 'wx' });
}

export async function renameItem(root: string, from: string, to: string): Promise<void> {
  const [source, target] = [resolveItem(root, from), resolveItem(root, to)];
  const [before, existing] = [await lstat(source), await lstat(target).catch(orNull)];
  // Where capitals don't matter, "Readme" and "README" are the same file, and changing them is fine.
  if (existing && existing.ino !== before.ino) throw new Error(`${to} already exists.`);
  await mkdir(dirname(target), { recursive: true });
  await rename(source, target);
}
