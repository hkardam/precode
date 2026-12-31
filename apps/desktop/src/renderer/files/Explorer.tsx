import { Button, Icon } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type KeyboardEvent } from 'react';
import type { ChangeCode, WorkingTree } from '../../shared/api.ts';
import { useWorkingTree } from '../git/useWorkingTree.ts';
import { call, isMac, refresh, refreshEvery } from '../lib/desktop.ts';
import { askName, attempt, confirm } from '../lib/dialogs.tsx';
import { useStore } from '../lib/store.ts';
import { followRename, followTrash, openFile, tabs } from './tabs.ts';

interface Selected {
  path: string;
  isFolder: boolean;
}

const parentOf = (path: string) => path.slice(0, Math.max(0, path.lastIndexOf('/')));
const within = (folder: string, name: string) => (folder ? `${folder}/${name}` : name);

function create(kind: 'file' | 'folder', folder: string, onCreated: (folder: string) => void) {
  askName({
    title: kind === 'file' ? 'New file' : 'New folder',
    label: 'Name, from the open folder',
    action: 'Create',
    initial: folder && `${folder}/`,
    async onSubmit(name) {
      const path = name.replace(/\/+$/, '');
      await call('files:create', path, kind);
      onCreated(kind === 'file' ? parentOf(path) : path);
      await refresh();
      if (kind === 'file') await openFile(path);
    },
  });
}

function rename(path: string) {
  askName({
    title: 'Rename or move',
    label: 'Name, from the open folder',
    action: 'Rename',
    initial: path,
    async onSubmit(name) {
      const target = name.replace(/\/+$/, '');
      if (target === path) return;
      await call('files:rename', path, target);
      followRename(path, target);
      await refresh();
    },
  });
}

async function trash(path: string) {
  if (!(await confirm('Move to the trash?', path, 'Move to trash'))) return;
  await attempt(`${path} wasn’t deleted`, async () => {
    await call('files:trash', path);
    followTrash(path);
    await refresh();
  });
}

/** What git says about each file, by its path in the open folder. */
function changesByPath(tree: WorkingTree | null | undefined): Map<string, ChangeCode> {
  const changes = new Map<string, ChangeCode>();
  for (const { path, staged, unstaged } of tree?.files ?? []) {
    if (path.startsWith(tree!.prefix)) changes.set(path.slice(tree!.prefix.length), (unstaged ?? staged)!);
  }
  return changes;
}

export function Explorer() {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = useState<Selected | null>(null);
  const { list, active } = useStore(tabs);
  const { data: tree } = useWorkingTree();
  const activeTab = list.find((tab) => tab.id === active);

  /** Opens a folder and the ones around it. */
  function reveal(folder: string) {
    const next = new Set(open);
    for (let path = folder; path; path = parentOf(path)) next.add(path);
    setOpen(next);
  }

  const target = selected ? (selected.isFolder ? selected.path : parentOf(selected.path)) : '';

  async function showMenu(item: Selected | null) {
    setSelected(item);
    const folder = item ? (item.isFolder ? item.path : parentOf(item.path)) : '';
    const choice = await call('menu:show', [
      { id: 'file', label: 'New file…' },
      { id: 'folder', label: 'New folder…' },
      ...(item
        ? [
            { id: 'rename', label: 'Rename or move…' },
            { id: 'trash', label: 'Move to trash…' },
          ]
        : []),
      { id: 'show', label: isMac ? 'Show in Finder' : 'Show in file manager' },
    ]);
    if (choice === 'file' || choice === 'folder') create(choice, folder, reveal);
    else if (choice === 'rename') rename(item!.path);
    else if (choice === 'trash') await trash(item!.path);
    else if (choice === 'show') await attempt('The folder can’t be shown', () => call('files:show', item?.path ?? ''));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const rows = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.tree-row')];
    const index = rows.indexOf(document.activeElement as HTMLButtonElement);
    const row = rows[index];
    if (!row || !selected) return;
    const isOpen = open.has(selected.path);
    if (event.key === 'ArrowDown') rows[index + 1]?.focus();
    else if (event.key === 'ArrowUp') rows[index - 1]?.focus();
    else if (event.key === 'ArrowRight' && selected.isFolder) isOpen ? rows[index + 1]?.focus() : row.click();
    else if (event.key === 'ArrowLeft' && selected.isFolder && isOpen) row.click();
    else if (event.key === 'ArrowLeft') rows.find((other) => other.dataset.path === parentOf(selected.path))?.focus();
    else if (event.key === 'F2') rename(selected.path);
    else if (event.key === 'Delete') void trash(selected.path);
    else return;
    event.preventDefault();
  }

  const shared: TreeProps = {
    open,
    selected: selected?.path ?? null,
    activePath: activeTab?.kind === 'file' ? activeTab.path : null,
    changes: changesByPath(tree),
    onSelect: setSelected,
    onToggle(path) {
      const next = new Set(open);
      if (!next.delete(path)) next.add(path);
      setOpen(next);
    },
    onMenu: (item) => void showMenu(item),
  };

  return (
    <>
      <div className="side-head">
        <span className="label pc-muted">FILES</span>
        <span className="pc-spacer" />
        <Button variant="ghost" size="sm" onClick={() => create('file', target, reveal)}>
          New file
        </Button>
        <Button variant="ghost" size="sm" onClick={() => create('folder', target, reveal)}>
          New folder
        </Button>
      </div>
      <div
        className="side-scroll"
        role="tree"
        aria-label="Files"
        onKeyDown={onKeyDown}
        onContextMenu={(event) => {
          event.preventDefault();
          void showMenu(null);
        }}
      >
        <Folder path="" depth={0} {...shared} />
      </div>
    </>
  );
}

interface TreeProps {
  open: ReadonlySet<string>;
  selected: string | null;
  activePath: string | null;
  changes: Map<string, ChangeCode>;
  onSelect: (item: Selected) => void;
  onToggle: (path: string) => void;
  onMenu: (item: Selected) => void;
}

function Folder({ path, depth, ...shared }: TreeProps & { path: string; depth: number }) {
  const { data, error } = useQuery({
    queryKey: ['folder', path],
    queryFn: () => call('files:list', path),
    refetchInterval: refreshEvery,
  });
  const indent = { paddingLeft: 8 + depth * 14 };
  // What was read before stays when a later try fails, such as for a folder that was just deleted.
  if (!data) return error && <p className="tree-note" style={indent}>{error.message}</p>;
  if (data.length === 0) return <p className="tree-note" style={indent}>Empty</p>;

  return data.map(({ name, isFolder }) => {
    const item = { path: within(path, name), isFolder };
    const isOpen = isFolder && shared.open.has(item.path);
    const change = shared.changes.get(item.path);
    const names = ['tree-row'];
    if (item.path === shared.activePath) names.push('tree-row--active');
    if (change) names.push(`change change--${tones[change]}`);
    return (
      <div key={name} role="none">
        <button
          type="button"
          role="treeitem"
          className={names.join(' ')}
          style={indent}
          data-path={item.path}
          aria-level={depth + 1}
          aria-expanded={isFolder ? isOpen : undefined}
          aria-selected={item.path === shared.selected}
          onFocus={() => shared.onSelect(item)}
          onClick={() => {
            shared.onSelect(item);
            if (isFolder) shared.onToggle(item.path);
            else void openFile(item.path);
          }}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
            shared.onMenu(item);
          }}
        >
          <span className={isOpen ? 'tree-row__arrow tree-row__arrow--open' : 'tree-row__arrow'}>{isFolder && '›'}</span>
          <Icon name={isFolder ? 'folder' : 'document'} width={14} height={14} />
          <span className="tree-row__name">{name}</span>
          {change && <span className="change__code">{change === '?' ? 'N' : change}</span>}
        </button>
        {isOpen && <Folder path={item.path} depth={depth + 1} {...shared} />}
      </div>
    );
  });
}

/** The colour of each kind of change. */
export const tones: Record<ChangeCode, 'new' | 'changed' | 'deleted'> = {
  '?': 'new',
  A: 'new',
  C: 'new',
  M: 'changed',
  R: 'changed',
  T: 'changed',
  D: 'deleted',
  U: 'deleted',
};
