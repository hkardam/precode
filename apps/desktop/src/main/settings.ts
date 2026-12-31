import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app } from 'electron';

const path = () => join(app.getPath('userData'), 'settings.json');

/** The folder that was open last, if it still exists. */
export function lastFolder(): string | null {
  try {
    const { folder } = JSON.parse(readFileSync(path(), 'utf8')) as { folder?: unknown };
    return typeof folder === 'string' && statSync(folder).isDirectory() ? folder : null;
  } catch {
    return null; // The first start, or a damaged file. Choosing a folder writes a new one.
  }
}

export function rememberFolder(folder: string) {
  writeFileSync(path(), JSON.stringify({ folder }));
}
