import { Button, EmptyState, Icon } from '@cadence/ui';
import { useEffect, useRef } from 'react';
import { Comparison } from '../git/Comparison.tsx';
import { isMac } from '../lib/desktop.ts';
import { attempt } from '../lib/dialogs.tsx';
import { useStore } from '../lib/store.ts';
import { activate, close, reload, save, tabs, type FileTab, type Tab } from './tabs.ts';

export function EditorArea() {
  const { list, active } = useStore(tabs);
  if (list.length === 0) {
    const key = isMac ? '⌘' : 'Ctrl+';
    return (
      <div className="editor-area editor-area--empty">
        <EmptyState title="No file open">
          <p className="pc-muted">Choose a file on the left. {key}S saves it, and {key}W closes it.</p>
        </EmptyState>
      </div>
    );
  }
  return (
    <div className="editor-area">
      <div className="file-tabs" role="tablist" aria-label="Open files">
        {list.map((tab) => (
          <TabButton key={tab.id} tab={tab} isActive={tab.id === active} />
        ))}
      </div>
      {list.map((tab) => (
        <div key={tab.id} className="editor-area__page" role="tabpanel" aria-label={tab.path} hidden={tab.id !== active}>
          {tab.kind === 'file' ? (
            <FileEditor tab={tab} isActive={tab.id === active} />
          ) : (
            <Comparison tab={tab} isActive={tab.id === active} />
          )}
        </div>
      ))}
    </div>
  );
}

function TabButton({ tab, isActive }: { tab: Tab; isActive: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const name = tab.path.slice(tab.path.lastIndexOf('/') + 1);
  const isDirty = tab.kind === 'file' && tab.isDirty;
  useEffect(() => {
    if (isActive) root.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [isActive]);
  return (
    <div
      ref={root}
      className={isActive ? 'file-tab file-tab--active' : 'file-tab'}
      title={tab.path}
      onAuxClick={(event) => event.button === 1 && void close(tab.id)}
    >
      <button type="button" role="tab" aria-selected={isActive} className="file-tab__name" onClick={() => activate(tab.id)}>
        <Icon name={tab.kind === 'file' ? 'document' : 'branch'} width={14} height={14} />
        {name}
        {tab.kind === 'compare' && <span className="pc-muted">{tab.isStaged ? '(staged)' : '(changes)'}</span>}
        {isDirty && <span className="file-tab__dot" role="img" aria-label="Not saved" />}
      </button>
      <Button variant="ghost" size="sm" icon="close" aria-label={`Close ${name}`} onClick={() => void close(tab.id)} />
    </div>
  );
}

function FileEditor({ tab, isActive }: { tab: FileTab; isActive: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const { view } = tab;

  useEffect(() => {
    root.current!.append(view.dom);
  }, [view]);
  useEffect(() => {
    if (!isActive) return;
    view.requestMeasure();
    view.focus();
  }, [view, isActive]);

  return (
    <>
      {tab.problem && (
        <div className="file-notice" role="status">
          <Icon name="warning" />
          {tab.problem === 'deleted' ? (
            <span>This file was deleted or moved. Saving puts it back.</span>
          ) : (
            <>
              <span>Another program changed this file, and you have changes that aren’t saved.</span>
              <Button size="sm" onClick={() => void attempt('The file can’t be read', () => reload(tab.id))}>
                Drop mine and load the file
              </Button>
            </>
          )}
          {tab.problem === 'deleted' && (
            <Button size="sm" onClick={() => void save(tab.id)}>
              Save
            </Button>
          )}
        </div>
      )}
      <div ref={root} className="file-editor" />
    </>
  );
}
