import { Button, EmptyState } from '@cadence/ui';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import type { ChangeCode, FileChange, WorkingTree } from '../../shared/api.ts';
import { tones } from '../files/Explorer.tsx';
import { openComparison } from '../files/tabs.ts';
import { call, isMac, refresh } from '../lib/desktop.ts';
import { attempt, confirm } from '../lib/dialogs.tsx';
import { useWorkingTree } from './useWorkingTree.ts';

/** More rows than this would make the window slow. */
const maxRows = 500;

/** Runs one git action at a time, and shows why when it fails. */
export function useGitAction() {
  const { mutateAsync, isPending } = useMutation({
    mutationKey: ['git'],
    scope: { id: 'git' },
    mutationFn: async ({ failure, action }: { failure: string; action: () => Promise<unknown> }) => {
      const isDone = await attempt(failure, action);
      await refresh();
      return isDone;
    },
  });
  return { isBusy: isPending, run: (failure: string, action: () => Promise<unknown>) => mutateAsync({ failure, action }) };
}

export function Changes() {
  const { data: tree, error } = useWorkingTree();
  const { isBusy, run } = useGitAction();

  if (tree) return <ChangeLists tree={tree} />;
  if (error) {
    return (
      <EmptyState title="Git can’t read this folder">
        <p className="pc-muted">{error.message}</p>
      </EmptyState>
    );
  }
  if (tree === undefined) return null;
  return (
    <EmptyState title="No git repository">
      <p className="pc-muted">This folder is not tracked by git yet.</p>
      <Button disabled={isBusy} onClick={() => void run('The repository wasn’t created', () => call('git:init'))}>
        Create a repository
      </Button>
    </EmptyState>
  );
}

/** A renamed file is two paths to git. */
const pathsOf = (files: FileChange[]) => files.flatMap(({ path, oldPath }) => (oldPath ? [oldPath, path] : [path]));

async function discard(files: FileChange[]): Promise<void> {
  const unknown = files.filter((file) => file.unstaged === '?').map((file) => file.path);
  const known = files.filter((file) => file.unstaged !== '?').map((file) => file.path);
  await call('git:discard', { known, unknown });
}

function ChangeLists({ tree }: { tree: WorkingTree }) {
  const [message, setMessage] = useState('');
  const { isBusy, run } = useGitAction();
  const staged = tree.files.filter((file) => file.staged);
  const unstaged = tree.files.filter((file) => file.unstaged);
  // Git has no single older version to go back to while a file is in conflict.
  const discardable = unstaged.filter((file) => file.unstaged !== 'U');
  const canCommit = staged.length > 0 && message.trim() !== '' && !isBusy;

  async function commit() {
    if (!canCommit) return;
    if (await run('Nothing was committed', () => call('git:commit', message))) setMessage('');
  }

  async function askDiscard(files: FileChange[]) {
    const isNew = files.every((file) => file.unstaged === '?');
    const what = files.length === 1 ? files[0]!.path : `${files.length} files`;
    const text = isNew
      ? `${what} will be moved to the trash.`
      : `Changes to ${what} that are not staged will be lost.${files.some((file) => file.unstaged === '?') ? ' New files go to the trash.' : ''}`;
    if (await confirm('Discard changes?', text, 'Discard')) {
      await run('Not everything was discarded', () => discard(files));
    }
  }

  return (
    <>
      <form
        className="commit-box"
        onSubmit={(event) => {
          event.preventDefault();
          void commit();
        }}
      >
        <textarea
          className="pc-textarea"
          aria-label="Commit message"
          placeholder={`Message (${isMac ? '⌘' : 'Ctrl+'}Enter commits)`}
          rows={3}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void commit();
          }}
        />
        <Button type="submit" variant="primary" icon="check" disabled={!canCommit}>
          {staged.length > 0 ? `Commit ${staged.length} staged` : 'Stage files to commit'}
        </Button>
      </form>
      <div className="side-scroll">
        {tree.files.length === 0 && <p className="tree-note">No changes since the last commit.</p>}
        <ChangeList
          title="Staged"
          files={staged}
          codeOf={(file) => file.staged!}
          onOpen={({ path, oldPath }) => openComparison({ path, isStaged: true, ...(oldPath && { oldPath }) })}
          actions={[
            {
              label: 'Unstage',
              isDisabled: isBusy,
              onRun: (files) => void run('Not unstaged', () => call('git:unstage', pathsOf(files))),
            },
          ]}
        />
        <ChangeList
          title="Changes"
          files={unstaged}
          codeOf={(file) => file.unstaged!}
          onOpen={({ path }) => openComparison({ path, isStaged: false })}
          actions={[
            {
              label: 'Discard',
              isDisabled: isBusy,
              appliesTo: (file) => discardable.includes(file),
              onRun: (files) => void askDiscard(files.filter((file) => discardable.includes(file))),
            },
            {
              label: 'Stage',
              isDisabled: isBusy,
              onRun: (files) => void run('Not staged', () => call('git:stage', files.map((file) => file.path))),
            },
          ]}
        />
      </div>
    </>
  );
}

interface ChangeListProps {
  title: string;
  files: FileChange[];
  codeOf: (file: FileChange) => ChangeCode;
  onOpen: (file: FileChange) => void;
  actions: {
    label: string;
    isDisabled: boolean;
    appliesTo?: (file: FileChange) => boolean;
    onRun: (files: FileChange[]) => void;
  }[];
}

function ChangeList({ title, files, codeOf, onOpen, actions }: ChangeListProps) {
  if (files.length === 0) return null;
  return (
    <section aria-label={title}>
      <div className="side-head">
        <span className="label pc-muted">{title.toUpperCase()}</span>
        <span className="pc-count">{files.length}</span>
        <span className="pc-spacer" />
        {actions.map(({ label, isDisabled, appliesTo, onRun }) => (
          <Button
            key={label}
            variant="ghost"
            size="sm"
            disabled={isDisabled || (appliesTo && !files.some(appliesTo))}
            onClick={() => onRun(files)}
          >
            {label} all
          </Button>
        ))}
      </div>
      {files.slice(0, maxRows).map((file) => {
        const code = codeOf(file);
        const slash = file.path.replace(/\/$/, '').lastIndexOf('/');
        return (
          <div key={file.path} className={`change-row change change--${tones[code]}`}>
            <button type="button" className="change-row__open" title={file.path} onClick={() => onOpen(file)}>
              <span className="change-row__name">{file.path.slice(slash + 1)}</span>
              {slash > 0 && <span className="change-row__folder">{file.path.slice(0, slash)}</span>}
            </button>
            {actions.map(
              ({ label, isDisabled, appliesTo, onRun }) =>
                (!appliesTo || appliesTo(file)) && (
                  <Button
                    key={label}
                    className="change-row__action"
                    variant="ghost"
                    size="sm"
                    disabled={isDisabled}
                    aria-label={`${label} ${file.path}`}
                    onClick={() => onRun([file])}
                  >
                    {label}
                  </Button>
                ),
            )}
            <span className="change__code">{code === '?' ? 'N' : code}</span>
          </div>
        );
      })}
      {files.length > maxRows && <p className="tree-note">And {files.length - maxRows} more.</p>}
    </section>
  );
}
