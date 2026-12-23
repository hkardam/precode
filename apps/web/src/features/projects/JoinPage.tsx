import { projectRoleDescriptions, projectRoleLabels, type InvitePreview } from '@cadence/contracts';
import { Button } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { AuthCard } from '../auth/AuthForm.tsx';
import { useSignOut } from '../auth/useSignOut.ts';

/** Where an invitation link leads, whether or not the person has an account yet. */
export function JoinPage() {
  const { secret = '' } = useParams();
  const invite = useQuery(queries.invite(secret));
  if (invite.isError) {
    return (
      <AuthCard title="Invitation">
        <p role="alert">{messageOf(invite.error)}</p>
        <Link to="/">Go to Cadence</Link>
      </AuthCard>
    );
  }
  return (
    <Loaded query={invite}>
      {(found) => (
        <AuthCard title={`Join ${found.projectName}`}>
          <p>
            {found.invitedBy.name} invited <strong>{found.email}</strong> as a{' '}
            {projectRoleLabels[found.role].toLowerCase()}.
          </p>
          <p className="small pc-muted">{projectRoleDescriptions[found.role]}.</p>
          <JoinActions secret={secret} invite={found} />
        </AuthCard>
      )}
    </Loaded>
  );
}

function JoinActions({ secret, invite }: { secret: string; invite: InvitePreview }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const me = useQuery(queries.me());
  const signOut = useSignOut();
  const accept = useMutation({
    mutationFn: () => api.acceptInvite(secret),
    onSuccess: async ({ projectId }) => {
      void client.invalidateQueries({ queryKey: queries.dashboard().queryKey });
      void client.invalidateQueries({ queryKey: ['tasks'] });
      await client.invalidateQueries({ queryKey: queries.projects().queryKey });
      showToast(`You joined ${invite.projectName}.`);
      void navigate(`/projects/${projectId}`, { replace: true });
    },
  });

  if (me.isPending) return null;

  if (!me.data) {
    const search = `?next=${encodeURIComponent(`/join/${secret}`)}`;
    return (
      <>
        <Link className="pc-btn pc-btn--primary" to={{ pathname: '/sign-up', search }} state={{ email: invite.email }}>
          Create an account
        </Link>
        <Link className="pc-btn" to={{ pathname: '/sign-in', search }} state={{ email: invite.email }}>
          I already have one
        </Link>
      </>
    );
  }

  if (me.data.email.toLowerCase() !== invite.email) {
    return (
      <>
        <p className="notice">
          You are signed in as {me.data.email}. Sign out first, then use {invite.email}.
        </p>
        <Button disabled={signOut.isPending} onClick={() => signOut.mutate()}>
          Sign out
        </Button>
      </>
    );
  }

  return (
    <>
      {accept.isError && (
        <p className="form-error" role="alert">
          {messageOf(accept.error)}
        </p>
      )}
      <Button variant="primary" disabled={accept.isPending} onClick={() => accept.mutate()}>
        {accept.isPending ? 'Joining…' : 'Join project'}
      </Button>
    </>
  );
}
