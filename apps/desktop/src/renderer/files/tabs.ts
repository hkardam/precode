import { indentWithTab } from '@codemirror/commands';
import { EditorState, type Text } from '@codemirror/state';
import { EditorView, keymap } from '@codemirror/view';
import { editorTheme } from '@cadence/ui/editor-theme';
import { basicSetup } from 'codemirror';
import { call, refresh, refreshEvery } from '../lib/desktop.ts';
import { attempt, choose, confirm } from '../lib/dialogs.tsx';
import { Store } from '../lib/store.ts';

export interface FileTab {
  kind: 'file';
  id: string;
  path: string;
  view: EditorView;
  /** The text as it was last read or saved. */
  saved: Text;
  version: string | null;
  lineEnd: '\n' | '\r\n';
  isDirty: boolean;
  /** What happened to the file on disk while it was open here. */
  problem: 'changed' | 'deleted' | null;
}

export interface CompareTab {
  kind: 'compare';
  id: string;
  /** From the top of the repository. */
  path: string;
  oldPath?: string;
  isStaged: boolean;
}

export type Tab = FileTab | CompareTab;

interface Tabs {
  list: readonly Tab[];
  active: string | null;
}

export const tabs = new Store<Tabs>({ list: [], active: null });

let nextId = 1;

const find = (id: string) => tabs.get().list.find((tab) => tab.id === id);
const fileTabs = () => tabs.get().list.filter((tab) => tab.kind === 'file');
const nameOf = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export const activate = (id: string) => tabs.set({ ...tabs.get(), active: id });

const add = (tab: Tab) => tabs.set({ list: [...tabs.get().list, tab], active: tab.id });

function updateFile(id: string, change: Partial<FileTab>) {
  const { list, active } = tabs.get();
  tabs.set({ list: list.map((tab) => (tab.id === id && tab.kind === 'file' ? { ...tab, ...change } : tab)), active });
}

function createView(id: string, text: string): EditorView {
  return new EditorView({
    state: EditorState.create({
      doc: text,
      extensions: [
        basicSetup,
        // Escape and then Tab still leaves the editor.
        keymap.of([indentWithTab]),
        editorTheme,
        EditorView.contentAttributes.of({ 'aria-label': 'File text' }),
        EditorView.updateListener.of((update) => {
          const tab = update.docChanged && find(id);
          if (!tab || tab.kind !== 'file') return;
          const isDirty = !update.state.doc.eq(tab.saved);
          if (isDirty !== tab.isDirty) updateFile(id, { isDirty });
        }),
      ],
    }),
  });
}

/** Windows line ends are kept. A file that mixes both gets the usual ones once it is saved. */
const lineEndOf = (text: string) => (/\r\n/.test(text) && !/(^|[^\r])\n/.test(text) ? '\r\n' : '\n');

const opening = new Set<string>();

export async function openFile(path: string) {
  const existing = fileTabs().find((tab) => tab.path === path);
  if (existing) return activate(existing.id);
  if (opening.has(path)) return;
  opening.add(path);
  await attempt(`${nameOf(path)} can’t be opened`, async () => {
    const { text, version } = await call('files:read', path);
    const id = `file-${nextId++}`;
    const view = createView(id, text);
    const saved = view.state.doc;
    add({ kind: 'file', id, path, view, saved, version, lineEnd: lineEndOf(text), isDirty: false, problem: null });
  });
  opening.delete(path);
}

export function openComparison(file: Pick<CompareTab, 'path' | 'oldPath' | 'isStaged'>) {
  const id = `compare-${file.isStaged ? 'staged' : 'unstaged'}-${file.path}`;
  if (find(id)) activate(id);
  else add({ kind: 'compare', id, ...file });
}

/** Tells whether the file was saved. */
export async function save(id: string): Promise<boolean> {
  const tab = find(id);
  if (tab?.kind !== 'file') return false;
  let isSaved = false;
  await attempt(`${nameOf(tab.path)} wasn’t saved`, async () => {
    const saved = tab.view.state.doc; // Typing may go on while this is written.
    const text = saved.sliceString(0, saved.length, tab.lineEnd);
    let version = await call('files:save', tab.path, text, tab.problem === 'deleted' ? null : tab.version);
    if (version === null) {
      const onDisk = await call('files:version', tab.path);
      const question = 'Another program changed this file after you opened it. Saving replaces those changes with yours.';
      if (onDisk !== null && !(await confirm('Replace the file on disk?', question, 'Replace'))) return;
      version = await call('files:save', tab.path, text, onDisk);
      if (version === null) throw new Error('The file changed again just now. Try once more.');
    }
    updateFile(id, { saved, version, problem: null, isDirty: !tab.view.state.doc.eq(saved) });
    isSaved = true;
    void refresh();
  });
  return isSaved;
}

/** Replaces only the part that differs, so the cursor and the scroll position stay. */
export async function reload(id: string) {
  const tab = find(id);
  if (tab?.kind !== 'file') return;
  const { text, version } = await call('files:read', tab.path);
  const { state } = tab.view;
  const before = state.doc.toString();
  const after = state.toText(text).toString();
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  const longest = Math.min(before.length, after.length) - start;
  while (end < longest && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  const saved = state.toText(text);
  updateFile(id, { saved, version, lineEnd: lineEndOf(text), isDirty: false, problem: null });
  if (before !== after) {
    tab.view.dispatch({ changes: { from: start, to: before.length - end, insert: after.slice(start, after.length - end) } });
  }
}

function remove(id: string) {
  const { list, active } = tabs.get();
  const index = list.findIndex((tab) => tab.id === id);
  const tab = list[index];
  if (!tab) return;
  const rest = list.filter((other) => other !== tab);
  const next = rest[Math.min(index, rest.length - 1)]?.id ?? null;
  tabs.set({ list: rest, active: active === id ? next : active });
  if (tab.kind === 'file') tab.view.destroy();
}

export async function close(id: string) {
  const tab = find(id);
  if (tab?.kind === 'file' && tab.isDirty) {
    const answer = await choose(`Save ${nameOf(tab.path)}?`, 'Its changes are lost when you close it without saving.', [
      { value: 'discard', label: 'Don’t save', variant: 'danger' },
      { value: 'save', label: 'Save', variant: 'primary' },
    ]);
    if (!answer || (answer === 'save' && !(await save(id)))) return;
  }
  remove(id);
}

export const hasUnsaved = () => fileTabs().some((tab) => tab.isDirty);

export function closeAll() {
  for (const tab of tabs.get().list) remove(tab.id);
}

const isWithin = (path: string, folder: string) => path === folder || path.startsWith(`${folder}/`);

/** Keeps tabs on their files after a file, or a folder around them, was renamed. */
export function followRename(from: string, to: string) {
  for (const tab of fileTabs()) {
    if (isWithin(tab.path, from)) updateFile(tab.id, { path: to + tab.path.slice(from.length) });
  }
}

/** Closes what was moved to the trash, unless it has changes that aren't saved. */
export function followTrash(path: string) {
  for (const tab of fileTabs()) {
    if (isWithin(tab.path, path) && !tab.isDirty) remove(tab.id);
  }
}

async function followDisk({ id, path, version }: FileTab) {
  const onDisk = await call('files:version', path);
  const tab = find(id);
  // Saved, renamed or closed in the meantime.
  if (tab?.kind !== 'file' || tab.path !== path || tab.version !== version) return;
  if (onDisk === null) return updateFile(id, { problem: 'deleted' });
  if (onDisk === version) {
    if (tab.problem === 'deleted') updateFile(id, { problem: null });
    return;
  }
  if (!tab.isDirty) return reload(id);
  if (tab.problem !== 'changed') updateFile(id, { problem: 'changed' });
}

/** Shows what other programs do to the open files. */
export function followFiles(): () => void {
  let isStopped = false;
  let timer: ReturnType<typeof setTimeout>;
  async function check() {
    // A file that can't be read right now, for example because it became binary, is tried again next time.
    if (!document.hidden) await Promise.all(fileTabs().map((tab) => followDisk(tab).catch(() => {})));
    if (!isStopped) timer = setTimeout(check, refreshEvery);
  }
  void check();
  return () => {
    isStopped = true;
    clearTimeout(timer);
  };
}
