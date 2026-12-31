import type { Branch, FileComparison, WorkingTree } from '@cadence/workspace';

export type { Branch, ChangeCode, FileChange, FileComparison, WorkingTree } from '@cadence/workspace';

/** Paths of files and folders start at the open folder and use forward slashes. The folder itself is "". */
export interface Entry {
  name: string;
  isFolder: boolean;
}

export interface FileContent {
  text: string;
  /** Changes whenever the file does. */
  version: string;
}

export interface MenuChoice {
  id: string;
  label: string;
}

/** Everything the window can ask of the main process. */
export interface Requests {
  /** The full path of the open folder. */
  'folder:current': () => Promise<string | null>;
  /** Lets the person choose a folder. Null when they cancel. */
  'folder:choose': () => Promise<string | null>;

  'files:list': (folder: string) => Promise<Entry[]>;
  'files:read': (path: string) => Promise<FileContent>;
  /** Null when the file is gone. */
  'files:version': (path: string) => Promise<string | null>;
  /** Saves over the given version. Null, and nothing saved, when the file has changed since. */
  'files:save': (path: string, text: string, version: string | null) => Promise<string | null>;
  'files:create': (path: string, kind: 'file' | 'folder') => Promise<void>;
  'files:rename': (from: string, to: string) => Promise<void>;
  /** Moves it to the system's trash. */
  'files:trash': (path: string) => Promise<void>;
  'files:show': (path: string) => Promise<void>;

  /** Null when the folder is not in a git repository. */
  'git:status': () => Promise<WorkingTree | null>;
  'git:init': () => Promise<void>;
  // The paths of these start at the top of the repository, as they do in WorkingTree.
  'git:stage': (paths: string[]) => Promise<void>;
  'git:unstage': (paths: string[]) => Promise<void>;
  /** Files that git doesn't know yet go to the trash. */
  'git:discard': (files: { known: string[]; unknown: string[] }) => Promise<void>;
  'git:compare': (file: { path: string; oldPath?: string; isStaged: boolean }) => Promise<FileComparison>;
  'git:commit': (message: string) => Promise<void>;
  'git:branches': () => Promise<Branch[]>;
  'git:switch': (name: string, options: { create: boolean }) => Promise<void>;
  'git:fetch': () => Promise<void>;
  'git:pull': () => Promise<void>;
  'git:push': () => Promise<void>;

  'terminal:open': (size: { cols: number; rows: number }) => Promise<number>;
  'terminal:write': (id: number, data: string) => Promise<void>;
  'terminal:resize': (id: number, size: { cols: number; rows: number }) => Promise<void>;
  /** Says how much output was shown, so a fast program can be slowed down. */
  'terminal:shown': (id: number, length: number) => Promise<void>;
  'terminal:close': (id: number) => Promise<void>;

  /** Shows the system's own menu at the pointer. */
  'menu:show': (choices: MenuChoice[]) => Promise<string | null>;
}

/** What the main process tells the window. */
export interface Events {
  'terminal:data': [id: number, data: string];
  'terminal:exit': [id: number];
}

export type Result = { value: unknown } | { error: string };

export interface Bridge {
  platform: string;
  call: (name: string, args: unknown[]) => Promise<Result>;
  on: (listener: (name: string, args: unknown[]) => void) => void;
}
