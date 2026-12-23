import { projectRoleLabels, projectRoleSchema, type Member, type Project, type ProjectRole } from '@cadence/contracts';
import { Avatar, Badge, Button, Dialog } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { api, queries } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { useMe } from '../auth/useMe.ts';
import { AddPersonDialog } from './AddPersonDialog.tsx';
import { usePeopleChange } from './usePeopleChange.ts';

export function PeopleCard({ project }: { project: Project }) {
  const members = useQuery(queries.members(project.id));
  const [isAdding, setIsAdding] = useState(false);
  const [leaving, setLeaving] = useState<Member | null>(null);
  return (
    <Loaded query={members}>
      {(list) => (
        <section className="pc-card" aria-labelledby="people-title">
          <div className="pc-card__head">
            <h2 className="pc-card__title" id="people-title">
              People
            </h2>
            <span className="pc-count">{list.length}</span>
            <span className="pc-spacer" />
            {project.can.manage && (
              <Button size="sm" icon="plus" onClick={() => setIsAdding(true)}>
                Add person
              </Button>
            )}
          </div>
          <ul className="pc-list">
            {list.map((member) => (
              <Person key={member.id} project={project} member={member} onRemove={() => setLeaving(member)} />
            ))}
          </ul>
          {isAdding && <AddPersonDialog project={project} onClose={() => setIsAdding(false)} />}
          {leaving && <RemoveDialog project={project} member={leaving} onClose={() => setLeaving(null)} />}
        </section>
      )}
    </Loaded>
  );
}

function Person({ project, member, onRemove }: { project: Project; member: Member; onRemove: () => void }) {
  const me = useMe();
  const change = usePeopleChange();
  /** Shown while it is being saved, so the menu doesn't jump back in the meantime. */
  const [nextRole, setNextRole] = useState<ProjectRole | null>(null);
  const isMe = member.id === me.id;

  function changeRole(role: ProjectRole) {
    setNextRole(role);
    change.mutate(
      async () => {
        await api.updateMember(project.id, member.id, { role });
        showToast(`${member.name} is now a ${projectRoleLabels[role].toLowerCase()}.`);
      },
      { onSettled: () => setNextRole(null) },
    );
  }

  return (
    <li className="pc-list__row person">
      <Avatar name={member.name} />
      <div className="pc-list__main">
        <div className="body-strong">
          {member.name}
          {isMe && <span className="pc-muted"> (you)</span>}
        </div>
        <div className="pc-list__meta">
          {member.email && <span className="person__email">{member.email}</span>}
          <span>{plural(member.openTasks, 'open task')}</span>
        </div>
      </div>
      {project.can.manage ? (
        <select
          className="pc-select pc-select--md"
          aria-label={`Role of ${member.name}`}
          value={nextRole ?? member.role}
          disabled={change.isPending}
          onChange={(event) => changeRole(projectRoleSchema.parse(event.target.value))}
        >
          {projectRoleSchema.options.map((role) => (
            <option key={role} value={role}>
              {projectRoleLabels[role]}
            </option>
          ))}
        </select>
      ) : (
        <Badge>{projectRoleLabels[member.role]}</Badge>
      )}
      {(project.can.manage || isMe) && (
        <Button variant="ghost" size="sm" aria-label={isMe ? undefined : `Remove ${member.name}`} onClick={onRemove}>
          {isMe ? 'Leave' : 'Remove'}
        </Button>
      )}
    </li>
  );
}

function RemoveDialog({ project, member, onClose }: { project: Project; member: Member; onClose: () => void }) {
  const navigate = useNavigate();
  const change = usePeopleChange();
  const isMe = member.id === useMe().id;
  const tasks = plural(member.openTasks, 'open task');

  function remove() {
    change.mutate(
      async () => {
        await api.removeMember(project.id, member.id);
        showToast(isMe ? `You left ${project.name}.` : `Removed ${member.name}.`);
        if (isMe) void navigate('/projects');
        else onClose();
      },
      { onError: onClose },
    );
  }

  return (
    <Dialog
      title={isMe ? `Leave ${project.name}?` : `Remove ${member.name}?`}
      onClose={onClose}
      actions={
        <>
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="danger" disabled={change.isPending} onClick={remove}>
            {isMe ? 'Leave project' : 'Remove'}
          </Button>
        </>
      }
    >
      <p>
        {isMe ? 'You will no longer see its tasks. ' : `${member.name} will no longer see ${project.name}. `}
        What {isMe ? 'you' : 'they'} wrote stays.
      </p>
      {member.openTasks > 0 && (
        <p className="notice">
          {isMe ? 'You have' : 'They have'} {tasks} here. Someone else has to be assigned before that work can continue.
        </p>
      )}
    </Dialog>
  );
}
