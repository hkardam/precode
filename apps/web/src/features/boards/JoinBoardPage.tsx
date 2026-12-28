import { Button } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { AuthCard } from '../auth/AuthForm.tsx';

/** Where a whiteboard's link leads, whether or not the person has an account yet. */
export function JoinBoardPage() {
  const { secret = '' } = useParams();
  const link = useQuery(queries.boardLink(secret));
  if (link.isError) {
    return (
      <AuthCard title="Whiteboard">
        <p role="alert">{messageOf(link.error)}</p>
        <Link to="/">Go to Cadence</Link>
      </AuthCard>
    );
  }
  return (
    <Loaded query={link}>
      {({ name, access }) => (
        <AuthCard title={name}>
          <p>
            You were sent a link to {access === 'draw' ? 'draw on' : 'view'} this whiteboard. Whoever is on it sees your
            name, and the project’s maintainers can also see your email address.
          </p>
          <OpenActions secret={secret} />
        </AuthCard>
      )}
    </Loaded>
  );
}

function OpenActions({ secret }: { secret: string }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const me = useQuery(queries.me());
  const open = useMutation({
    mutationFn: () => api.openBoardLink(secret),
    onSuccess: ({ boardId }) => {
      void client.invalidateQueries({ queryKey: queries.boards().queryKey });
      client.removeQueries({ queryKey: queries.board(boardId).queryKey });
      void navigate(`/boards/${boardId}`, { replace: true });
    },
  });

  if (me.isPending) return null;
  if (!me.data) {
    const search = `?next=${encodeURIComponent(`/boards/join/${secret}`)}`;
    return (
      <>
        <p className="small pc-muted">You need a Cadence account to open it.</p>
        <Link className="pc-btn pc-btn--primary" to={{ pathname: '/sign-up', search }}>
          Create an account
        </Link>
        <Link className="pc-btn" to={{ pathname: '/sign-in', search }}>
          I already have one
        </Link>
      </>
    );
  }
  return (
    <>
      {open.isError && (
        <p className="form-error" role="alert">
          {messageOf(open.error)}
        </p>
      )}
      <Button variant="primary" disabled={open.isPending} onClick={() => open.mutate()}>
        {open.isPending ? 'Opening…' : `Open as ${me.data.name}`}
      </Button>
    </>
  );
}
