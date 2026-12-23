import { projectRoleLabels, type AddPersonResult, type Invite, type Project } from '@cadence/contracts';
import { Badge, Button } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { api, queries } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';
import { InviteLink } from './InviteLink.tsx';
import { usePeopleChange } from './usePeopleChange.ts';

/** People who were invited and have not joined yet. Not shown while there are none. */
export function InvitesCard({ project }: { project: Project }) {
  const invites = useQuery(queries.invites(project.id));
  const [renewed, setRenewed] = useState<Extract<AddPersonResult, { outcome: 'invited' }> | null>(null);
  return (
    <>
      {invites.data && invites.data.length > 0 && (
        <section className="pc-card" aria-labelledby="invites-title">
          <div className="pc-card__head">
            <h2 className="pc-card__title" id="invites-title">
              Invited, not joined yet
            </h2>
          </div>
          <ul className="pc-list">
            {invites.data.map((invite) => (
              <InviteRow key={invite.id} project={project} invite={invite} onRenew={setRenewed} />
            ))}
          </ul>
        </section>
      )}
      {renewed && <InviteLink {...renewed} onClose={() => setRenewed(null)} />}
    </>
  );
}

interface InviteRowProps {
  project: Project;
  invite: Invite;
  onRenew: (result: Extract<AddPersonResult, { outcome: 'invited' }>) => void;
}

function InviteRow({ project, invite, onRenew }: InviteRowProps) {
  const renew = usePeopleChange();
  const cancel = usePeopleChange();
  const days = Math.max(1, Math.ceil((Date.parse(invite.expiresAt) - Date.now()) / 86_400_000));
  return (
    <li className="pc-list__row person">
      <div className="pc-list__main">
        <div className="body-strong person__email">{invite.email}</div>
        <div className="pc-list__meta">
          <span>invited by {invite.invitedBy.name}</span>
          <span>{days === 1 ? 'link expires within a day' : `link works for ${days} more days`}</span>
        </div>
      </div>
      <Badge>{projectRoleLabels[invite.role]}</Badge>
      <Button
        size="sm"
        aria-label={`New link for ${invite.email}`}
        disabled={renew.isPending}
        onClick={() =>
          renew.mutate(async () => {
            const result = await api.addPerson(project.id, { email: invite.email, role: invite.role });
            if (result.outcome === 'invited') onRenew(result);
            else showToast(`Added ${result.name}.`);
          })
        }
      >
        New link
      </Button>
      <Button
        variant="ghost"
        size="sm"
        aria-label={`Cancel the invitation for ${invite.email}`}
        disabled={cancel.isPending}
        onClick={() =>
          cancel.mutate(async () => {
            await api.revokeInvite(project.id, invite.id);
            showToast(`The link for ${invite.email} no longer works.`);
          })
        }
      >
        Cancel
      </Button>
    </li>
  );
}
