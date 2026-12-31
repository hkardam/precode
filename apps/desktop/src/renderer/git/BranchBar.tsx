import { Button, Dialog, Icon } from '@cadence/ui';
import { useIsMutating, useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import type { WorkingTree } from '../../shared/api.ts';
import { call } from '../lib/desktop.ts';
import { showDialog } from '../lib/dialogs.tsx';
import { useGitAction } from './Changes.tsx';
import { useWorkingTree } from './useWorkingTree.ts';

/** The branch, and what goes to and from the remote. */
export function BranchBar() {
  const { data: tree } = useWorkingTree();
  const { run } = useGitAction();
  const isBusy = useIsMutating({ mutationKey: ['git'] }) > 0;
  if (!tree) return null;
  return (
    <>
      <button
        type="button"
        className="status-item"
        title="Switch branch"
        onClick={() => showDialog((close) => <BranchDialog tree={tree} onClose={close} />)}
      >
        <Icon name="branch" width={14} height={14} />
        {tree.branch ?? 'No branch'}
      </button>
      {tree.upstream ? (
        <>
          <button
            type="button"
            className="status-item"
            disabled={isBusy}
            title={`Look for new commits on ${tree.upstream}`}
            onClick={() => void run('Nothing was fetched', () => call('git:fetch'))}
          >
            Fetch
          </button>
          <button
            type="button"
            className="status-item"
            disabled={isBusy}
            onClick={() => void run('The pull didn’t finish', () => call('git:pull'))}
          >
            Pull{tree.behind > 0 && ` ↓${tree.behind}`}
          </button>
          <button
            type="button"
            className="status-item"
            disabled={isBusy}
            onClick={() => void run('Nothing was pushed', () => call('git:push'))}
          >
            Push{tree.ahead > 0 && ` ↑${tree.ahead}`}
          </button>
        </>
      ) : (
        tree.branch && (
          <button
            type="button"
            className="status-item"
            disabled={isBusy}
            title="Push this branch to the remote for the first time"
            onClick={() => void run('The branch wasn’t published', () => call('git:push'))}
          >
            Publish branch
          </button>
        )
      )}
      {isBusy && <span className="status-note">Working…</span>}
    </>
  );
}

function BranchDialog({ tree, onClose }: { tree: WorkingTree; onClose: () => void }) {
  const [text, setText] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // Runs after the dialog has opened, which puts the focus on its first button.
  useEffect(() => input.current!.focus(), []);
  const { data: branches = [] } = useQuery({ queryKey: ['git', 'branches'], queryFn: () => call('git:branches') });
  const { isBusy, run } = useGitAction();
  const name = text.trim();
  const matches = branches.filter((branch) => branch.name.toLowerCase().includes(name.toLowerCase()));
  const isNew = name !== '' && !branches.some((branch) => branch.name === name);

  async function go(branch: string, create: boolean) {
    onClose();
    await run(`Still on ${tree.branch ?? 'the same commit'}`, () => call('git:switch', branch, { create }));
  }

  return (
    <Dialog title="Switch branch" onClose={onClose} actions={<span className="small pc-muted">A new branch starts from where you are now.</span>}>
      <form
        className="branch-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (name && !isNew) void go(name, false);
          else if (isNew && matches.length === 0) void go(name, true);
        }}
      >
        <input
          ref={input}
          className="pc-input pc-mono"
          aria-label="Find or name a branch"
          placeholder="Find a branch, or name a new one"
          spellCheck={false}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        {isNew && (
          <Button icon="plus" disabled={isBusy} onClick={() => void go(name, true)}>
            Create
          </Button>
        )}
      </form>
      <div className="branch-list">
        {matches.map((branch) => (
          <button
            key={branch.name}
            type="button"
            className="branch-row"
            disabled={isBusy || branch.name === tree.branch}
            onClick={() => void go(branch.name, false)}
          >
            <span className="pc-mono">{branch.name}</span>
            {branch.name === tree.branch && <span className="small pc-muted">Current</span>}
            {branch.isRemote && <span className="small pc-muted">On the remote</span>}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
