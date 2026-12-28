import type { Board, BoardPerson } from '@cadence/contracts';
import { Avatar, Badge, Button, EmptyState } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { queries } from '../../lib/api.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import type { CanvasHandle } from './Canvas.tsx';
import type { BoardStatus } from './live.ts';

// Large, so it only loads with the first whiteboard.
const Canvas = lazy(() => import('./Canvas.tsx'));

export function BoardPage() {
  const { id = '' } = useParams();
  const board = useQuery(queries.board(id));
  return <Loaded query={board}>{(loaded) => <OpenBoard key={loaded.id} board={loaded} />}</Loaded>;
}

const statusTexts: Record<BoardStatus, string> = {
  connecting: 'Connecting…',
  live: '',
  offline: 'Reconnecting… Keep this page open, so that your changes are sent.',
};

function OpenBoard({ board }: { board: Board }) {
  const canvas = useRef<CanvasHandle>(null);
  const [status, setStatus] = useState<BoardStatus>('connecting');
  const [people, setPeople] = useState<BoardPerson[]>([]);
  const [canDraw, setCanDraw] = useState(board.can.draw);
  const [isGone, setIsGone] = useState(false);

  if (isGone) {
    return (
      <div className="pc-card">
        <title>Whiteboard closed · Cadence</title>
        <EmptyState title="You can’t open this whiteboard any more">
          <p>It was deleted, or you no longer have access to it.</p>
          <p className="empty__action">
            <Link to="/boards">See your whiteboards</Link>
          </p>
        </EmptyState>
      </div>
    );
  }
  // Someone with two windows open is shown once.
  const users = [...new Map(people.map(({ user }) => [user.id, user])).values()];
  return (
    <section className="whiteboard" aria-label={board.name}>
      <title>{`${board.name} · Cadence`}</title>
      <div className="whiteboard__head">
        <div className="whiteboard__name">
          <Link className="small" to={`/projects/${board.project.id}/boards`}>
            {board.project.name}
          </Link>
          <h1>{board.name}</h1>
        </div>
        {!canDraw && <Badge>View only</Badge>}
        <span className="small pc-muted" role="status">
          {statusTexts[status]}
        </span>
        <span className="pc-spacer" />
        <ul className="whiteboard__people" aria-label="On this whiteboard now">
          {users.map((user) => (
            <li key={user.id}>
              <Avatar name={user.name} size="sm" />
              <span className="visually-hidden">{user.name}</span>
            </li>
          ))}
        </ul>
        <Button size="sm" icon="download" disabled={status === 'connecting'} onClick={() => canvas.current?.exportImage()}>
          Export image
        </Button>
      </div>
      <div className="whiteboard__canvas">
        <Suspense
          fallback={
            <p className="whiteboard__loading pc-muted" role="status">
              Loading the whiteboard…
            </p>
          }
        >
          <Canvas
            ref={canvas}
            board={board}
            canDraw={canDraw && status !== 'connecting'}
            onStatus={setStatus}
            onPeople={setPeople}
            onAccess={setCanDraw}
            onGone={() => setIsGone(true)}
          />
        </Suspense>
      </div>
    </section>
  );
}
