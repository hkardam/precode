import { Button, Icon } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { EditorArea } from './files/EditorArea.tsx';
import { Explorer } from './files/Explorer.tsx';
import { close, closeAll, followFiles, hasUnsaved, save, tabs } from './files/tabs.ts';
import { BranchBar } from './git/BranchBar.tsx';
import { Changes } from './git/Changes.tsx';
import { useWorkingTree } from './git/useWorkingTree.ts';
import { call, isMac, queryClient } from './lib/desktop.ts';
import { attempt, confirm } from './lib/dialogs.tsx';
import { Divider } from './lib/Divider.tsx';
import { arrange, layout } from './lib/layout.ts';
import { useStore } from './lib/store.ts';
import { TerminalPanel } from './terminal/TerminalPanel.tsx';
import { forgetTerminals } from './terminal/terminals.ts';

const folderKey = ['app', 'folder'];

async function chooseFolder() {
  const before = queryClient.getQueryData<string | null>(folderKey);
  const question = 'Some files have changes that are not saved. They will be lost.';
  if (hasUnsaved() && !(await confirm('Open another folder?', question, 'Open without saving'))) return;
  await attempt('The folder can’t be opened', async () => {
    const folder = await call('folder:choose');
    if (!folder || folder === before) return;
    closeAll();
    forgetTerminals();
    queryClient.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== 'app' });
    queryClient.setQueryData(folderKey, folder);
  });
}

function onKeyDown(event: KeyboardEvent) {
  if (event.ctrlKey && event.code === 'Backquote') {
    event.preventDefault();
    return arrange({ isTerminalOpen: !layout.get().isTerminalOpen });
  }
  const isCommand = isMac ? event.metaKey : event.ctrlKey;
  if (!isCommand || event.shiftKey || event.altKey) return;
  // Shells use these keys too, and a dialog should be answered first.
  if ((event.target as Element).closest?.('.terminal-panel') && !isMac) return;
  if (document.querySelector('dialog[open]')) return;
  const { active } = tabs.get();
  if (event.key === 's') {
    event.preventDefault();
    if (active) void save(active);
  } else if (event.key === 'w') {
    event.preventDefault();
    if (active) void close(active);
  } else if (event.key === 'o') {
    event.preventDefault();
    void chooseFolder();
  }
}

function onBeforeUnload(event: BeforeUnloadEvent) {
  if (hasUnsaved()) event.preventDefault();
}

export function App() {
  const { data: folder } = useQuery({ queryKey: folderKey, queryFn: () => call('folder:current'), staleTime: Infinity, refetchOnWindowFocus: false });

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  if (folder === undefined) return null;
  if (folder === null) {
    return (
      <main className="welcome">
        <h1 className="title">Cadence</h1>
        <p className="pc-muted">Open a project folder to see its files, changes and a terminal.</p>
        <Button variant="primary" icon="folder" onClick={() => void chooseFolder()}>
          Open folder
        </Button>
      </main>
    );
  }
  return <Workspace key={folder} folder={folder} />;
}

function Workspace({ folder }: { folder: string }) {
  const { theme, sidebar, sidebarWidth, isTerminalOpen, terminalHeight } = useStore(layout);
  const { data: tree } = useWorkingTree();
  const name = folder.split(/[/\\]/).filter(Boolean).at(-1) ?? folder;

  useEffect(followFiles, []);
  useEffect(() => {
    document.title = `${name} – Cadence`;
  }, [name]);

  return (
    <div className="workspace">
      <div className="workspace__main">
        <aside className="sidebar" style={{ width: sidebarWidth }}>
          <button type="button" className="sidebar__folder" title={`${folder}\nOpen another folder`} onClick={() => void chooseFolder()}>
            <Icon name="folder" />
            <span>{name}</span>
          </button>
          <div className="pc-tabs" role="tablist" aria-label="Sidebar">
            <button type="button" role="tab" className="pc-tab" aria-selected={sidebar === 'files'} onClick={() => arrange({ sidebar: 'files' })}>
              Files
            </button>
            <button type="button" role="tab" className="pc-tab" aria-selected={sidebar === 'changes'} onClick={() => arrange({ sidebar: 'changes' })}>
              Changes
              {tree && tree.files.length > 0 && <span className="pc-count">{tree.files.length}</span>}
            </button>
          </div>
          {/* Both stay, so open folders and a half-written message are kept. */}
          <div className="sidebar__page" hidden={sidebar !== 'files'}>
            <Explorer />
          </div>
          <div className="sidebar__page" hidden={sidebar !== 'changes'}>
            <Changes />
          </div>
        </aside>
        <Divider
          label="Width of the sidebar"
          direction="vertical"
          value={sidebarWidth}
          min={200}
          max={() => window.innerWidth * 0.6}
          sign={1}
          onChange={(value) => arrange({ sidebarWidth: value })}
        />
        <main className="workspace__center">
          <EditorArea />
          {isTerminalOpen && (
            <>
              <Divider
                label="Height of the terminal"
                direction="horizontal"
                value={terminalHeight}
                min={100}
                max={() => window.innerHeight * 0.75}
                sign={-1}
                onChange={(value) => arrange({ terminalHeight: value })}
              />
              <TerminalPanel height={terminalHeight} />
            </>
          )}
        </main>
      </div>
      <footer className="status-bar">
        <BranchBar />
        <span className="pc-spacer" />
        <button type="button" className="status-item" aria-pressed={isTerminalOpen} title="Ctrl+`" onClick={() => arrange({ isTerminalOpen: !isTerminalOpen })}>
          <Icon name="code" width={14} height={14} />
          Terminal
        </button>
        <button
          type="button"
          className="status-item"
          aria-label={theme === 'dark' ? 'Use the light theme' : 'Use the dark theme'}
          onClick={() => arrange({ theme: theme === 'dark' ? 'light' : 'dark' })}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} width={14} height={14} />
        </button>
      </footer>
    </div>
  );
}
