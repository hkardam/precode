import type { Board } from '@cadence/contracts';
import { Button, EmptyState, Field, Icon, Menu, type MenuItem } from '@cadence/ui';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, queries } from '../../lib/api.ts';
import { FormDialog } from '../../lib/FormDialog.tsx';
import { timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { useProject } from '../projects/useProject.ts';

/** Every whiteboard the person can open. */
export function BoardsPage() {
  const boards = useQuery(queries.boards());
  return (
    <>
      <title>Whiteboards · Cadence</title>
      <div className="pc-pagehead">
        <h1>Whiteboards</h1>
      </div>
      <Loaded query={boards}>
        {(loaded) => (
          <section className="pc-card" aria-label="Whiteboards">
            {loaded.length ? (
              <BoardList boards={loaded} showsProject />
            ) : (
              <EmptyState title="No whiteboards yet">
                <p>Whiteboards belong to a project. Open one and choose its Whiteboards tab to start drawing.</p>
                <p className="empty__action">
                  <Link to="/projects">See your projects</Link>
                </p>
              </EmptyState>
            )}
          </section>
        )}
      </Loaded>
    </>
  );
}

export function ProjectBoards() {
  const project = useProject();
  const boards = useQuery(queries.projectBoards(project.id));
  const [isCreating, setIsCreating] = useState(false);
  return (
    <>
      <title>{`Whiteboards · ${project.name} · Cadence`}</title>
      <Loaded query={boards}>
        {({ boards: loaded, can }) => (
          <section className="pc-card" aria-labelledby="boards-title">
            <div className="pc-card__head">
              <h2 className="pc-card__title" id="boards-title">
                Whiteboards
              </h2>
              <span className="pc-spacer" />
              {can.create && (
                <Button size="sm" variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
                  New whiteboard
                </Button>
              )}
            </div>
            {loaded.length ? (
              <BoardList boards={loaded} />
            ) : (
              <EmptyState title="No whiteboards yet">
                {can.create
                  ? 'Create one to sketch together. Everyone in this project can open it.'
                  : 'People who work on this project can add them.'}
              </EmptyState>
            )}
          </section>
        )}
      </Loaded>
      {isCreating && <NewBoardDialog projectId={project.id} onClose={() => setIsCreating(false)} />}
    </>
  );
}

type Asking = { what: 'rename' | 'delete'; board: Board };

function BoardList({ boards, showsProject = false }: { boards: Board[]; showsProject?: boolean }) {
  const [asking, setAsking] = useState<Asking | null>(null);
  const close = () => setAsking(null);
  const itemsFor = (board: Board): MenuItem[] => [
    ...(board.can.rename
      ? [{ label: 'Rename', icon: 'edit' as const, onSelect: () => setAsking({ what: 'rename', board }) }]
      : []),
    ...(board.can.delete
      ? [{ label: 'Delete', icon: 'trash' as const, danger: true, onSelect: () => setAsking({ what: 'delete', board }) }]
      : []),
  ];
  return (
    <>
      <ul className="pc-list">
        {boards.map((board) => {
          const items = itemsFor(board);
          return (
            <li key={board.id} className="doc-row">
              <Link className="pc-list__row doc-row__link" to={`/boards/${board.id}`}>
                <Icon name="whiteboard" />
                <span className="pc-list__main">
                  <span className="pc-list__title doc-row__name">{board.name}</span>
                  <span className="pc-list__meta">
                    {showsProject && `${board.project?.name ?? 'Shared by link'} · `}Created by {board.createdBy.name} · changed{' '}
                    {timeAgo(board.updatedAt)}
                  </span>
                </span>
              </Link>
              {items.length > 0 && (
                <Menu
                  label={`Actions for ${board.name}`}
                  trigger={<Icon name="more" />}
                  triggerClassName="pc-btn pc-btn--ghost pc-btn--sm icon-btn"
                  items={items}
                />
              )}
            </li>
          );
        })}
      </ul>
      {asking?.what === 'rename' && <RenameBoardDialog board={asking.board} onClose={close} />}
      {asking?.what === 'delete' && <DeleteBoardDialog board={asking.board} onClose={close} />}
    </>
  );
}

function useRefreshBoards() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queries.boards().queryKey });
}

const NameField = ({ defaultValue }: { defaultValue?: string }) => (
  <Field label="Name">
    <input
      className="pc-input"
      name="name"
      required
      maxLength={120}
      autoFocus
      autoComplete="off"
      defaultValue={defaultValue}
      placeholder="Checkout flow"
    />
  </Field>
);

function NewBoardDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  return (
    <FormDialog
      title="New whiteboard"
      action="Create whiteboard"
      onSettled={useRefreshBoards()}
      onClose={onClose}
      onSubmit={async (form) => {
        const board = await api.createBoard(projectId, { name: String(form.get('name')) });
        client.setQueryData(queries.board(board.id).queryKey, board);
        void navigate(`/boards/${board.id}`);
      }}
    >
      <NameField />
    </FormDialog>
  );
}

function RenameBoardDialog({ board, onClose }: { board: Board; onClose: () => void }) {
  const client = useQueryClient();
  return (
    <FormDialog
      title={`Rename ${board.name}`}
      action="Rename"
      onSettled={useRefreshBoards()}
      onClose={onClose}
      onSubmit={async (form) => {
        const renamed = await api.updateBoard(board.id, { name: String(form.get('name')) });
        client.setQueryData(queries.board(board.id).queryKey, renamed);
      }}
    >
      <NameField defaultValue={board.name} />
    </FormDialog>
  );
}

function DeleteBoardDialog({ board, onClose }: { board: Board; onClose: () => void }) {
  const client = useQueryClient();
  return (
    <FormDialog
      title={`Delete ${board.name}?`}
      action="Delete whiteboard"
      isDangerous
      onSettled={useRefreshBoards()}
      onClose={onClose}
      onSubmit={async () => {
        await api.deleteBoard(board.id);
        client.removeQueries({ queryKey: queries.board(board.id).queryKey });
        showToast(`Deleted ${board.name}.`);
      }}
    >
      <p>This deletes the whiteboard and everything on it for everyone. It can’t be undone.</p>
    </FormDialog>
  );
}
