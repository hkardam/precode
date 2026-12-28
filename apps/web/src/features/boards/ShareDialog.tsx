import { linkAccessSchema, type Board, type BoardSharing } from '@cadence/contracts';
import { Avatar, Button, Dialog, Field } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, messageOf, queries } from '../../lib/api.ts';
import { CopyField } from '../../lib/CopyField.tsx';
import { plural } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';

export function ShareDialog({ board, onClose }: { board: Board; onClose: () => void }) {
  const sharing = useQuery(queries.boardSharing(board.id));
  return (
    // The canvas listens to keys anywhere on the page, and Delete here must not delete a shape.
    <div onKeyDown={(event) => event.stopPropagation()}>
      <Dialog
        title={`Share ${board.name}`}
        onClose={onClose}
        actions={
          <>
            <span className="pc-spacer" />
            <Button onClick={onClose}>Done</Button>
          </>
        }
      >
        <Loaded query={sharing}>
          {(loaded) => (
            <div className="share">
              <InvitePeople board={board} sharing={loaded} />
              {board.can.share && <BoardLink board={board} sharing={loaded} />}
            </div>
          )}
        </Loaded>
      </Dialog>
    </div>
  );
}

interface PartProps {
  board: Board;
  sharing: BoardSharing;
}

function InvitePeople({ board, sharing: { people, canMessage } }: PartProps) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const invite = useMutation({
    mutationFn: () => api.inviteToBoard(board.id, { userIds: [...chosen] }),
    onSuccess: () => {
      showToast(`Invited ${chosen.size === 1 ? '1 person' : `${chosen.size} people`}.`);
      setChosen(new Set());
    },
    onError: (error) => showToast(messageOf(error), 'error'),
  });

  function toggle(id: string) {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  }

  return (
    <section className="stack-sm" aria-labelledby="share-people">
      <h3 id="share-people">People in {board.project?.name}</h3>
      {!people.length ? (
        <p className="small pc-muted">Nobody else is in this project yet.</p>
      ) : canMessage ? (
        <>
          <p className="small pc-muted">
            They can already open this whiteboard. An invitation sends them a Slack message with a link, if their Slack
            account uses the same email address.
          </p>
          <ul className="share__people">
            {people.map(({ id, name }) => (
              <li key={id}>
                <label>
                  <input type="checkbox" checked={chosen.has(id)} onChange={() => toggle(id)} />
                  <Avatar name={name} size="sm" />
                  {name}
                </label>
              </li>
            ))}
          </ul>
          <div>
            <Button
              size="sm"
              variant="primary"
              icon="send"
              disabled={!chosen.size || invite.isPending}
              onClick={() => invite.mutate()}
            >
              Send invitation
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="small pc-muted">
            They can already open this whiteboard. Cadence can’t send Slack messages for this project, so send them its
            address yourself. It only works for people in the project.
          </p>
          <CopyField label="Address of this whiteboard" value={`${location.origin}/boards/${board.id}`} />
        </>
      )}
    </section>
  );
}

function BoardLink({ board, sharing: { link, guests } }: PartProps) {
  const client = useQueryClient();
  const [isResetting, setIsResetting] = useState(false);
  const { queryKey } = queries.boardSharing(board.id);
  const change = useMutation({
    mutationFn: (work: () => Promise<BoardSharing>) => work(),
    onSuccess: (sharing) => {
      client.setQueryData(queryKey, sharing);
      setIsResetting(false);
    },
    onError: (error) => {
      showToast(messageOf(error), 'error');
      void client.invalidateQueries({ queryKey });
    },
  });

  return (
    <section className="stack-sm" aria-labelledby="share-link">
      <h3 id="share-link">Anyone with the link</h3>
      <p className="small pc-muted">
        For people outside the project. They need a Cadence account, and see this whiteboard only.
      </p>
      <Field label="The link">
        <select
          className="pc-input"
          value={link?.access ?? 'off'}
          disabled={change.isPending}
          onChange={({ target }) => {
            const access = target.value === 'off' ? null : linkAccessSchema.parse(target.value);
            change.mutate(() => api.updateBoardLink(board.id, { access }));
          }}
        >
          <option value="off">is off</option>
          <option value="view">lets people view</option>
          <option value="draw">lets people draw</option>
        </select>
      </Field>
      {link && (
        <>
          {link.url ? (
            <CopyField label="Link to this whiteboard" value={link.url} />
          ) : (
            <p className="notice">This link can’t be shown any more. Reset it to get a new one.</p>
          )}
          {isResetting ? (
            <div className="notice stack-sm">
              <p>The old link stops working, and everyone who came by it has to use the new one.</p>
              <div className="pc-row-flex">
                <Button
                  size="sm"
                  variant="danger"
                  disabled={change.isPending}
                  onClick={() => change.mutate(() => api.resetBoardLink(board.id))}
                >
                  Reset the link
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setIsResetting(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button size="sm" variant="ghost" icon="refresh" onClick={() => setIsResetting(true)}>
                Reset link…
              </Button>
            </div>
          )}
          <p className="small pc-muted">
            {guests.length
              ? 'Turning the link off removes everyone who came by it:'
              : 'Nobody has used this link yet.'}
          </p>
          {guests.length > 0 && (
            <ul className="share__people">
              {guests.map(({ id, name, email }) => (
                <li key={id}>
                  <Avatar name={name} size="sm" />
                  <span className="share__name">
                    {name}
                    {email && <span className="hint"> {email}</span>}
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${name}`}
                    disabled={change.isPending}
                    onClick={() =>
                      change.mutate(async () => {
                        await api.removeBoardGuest(board.id, id);
                        return api.boardSharing(board.id);
                      })
                    }
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}
