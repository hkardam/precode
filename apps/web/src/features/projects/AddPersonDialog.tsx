import {
  projectRoleDescriptions,
  projectRoleLabels,
  projectRoleSchema,
  type AddPersonResult,
  type Project,
} from '@cadence/contracts';
import { Button, Dialog, Field } from '@cadence/ui';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';
import { InviteLink } from './InviteLink.tsx';
import { usePeopleChange } from './usePeopleChange.ts';

export function AddPersonDialog({ project, onClose }: { project: Project; onClose: () => void }) {
  const add = usePeopleChange({ toastErrors: false });
  const [invited, setInvited] = useState<Extract<AddPersonResult, { outcome: 'invited' }> | null>(null);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = { email: String(form.get('email')), role: projectRoleSchema.parse(form.get('role')) };
    add.mutate(async () => {
      const result = await api.addPerson(project.id, input);
      if (result.outcome === 'invited') return setInvited(result);
      showToast(`Added ${result.name}.`);
      onClose();
    });
  }

  if (invited) return <InviteLink {...invited} onClose={onClose} />;

  return (
    <Dialog
      title={`Add someone to ${project.name}`}
      onClose={onClose}
      actions={
        <>
          {add.isError && (
            <p className="form-error" role="alert">
              {messageOf(add.error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="add-person" variant="primary" disabled={add.isPending}>
            {add.isPending ? 'Adding…' : 'Add'}
          </Button>
        </>
      }
    >
      <form id="add-person" className="stack-sm" onSubmit={onSubmit}>
        <div className="field-row">
          <Field label="Email">
            <input className="pc-input" name="email" type="email" required maxLength={254} autoFocus />
          </Field>
          <Field label="Role">
            <select className="pc-select pc-select--md" name="role" defaultValue="developer">
              {projectRoleSchema.options.map((role) => (
                <option key={role} value={role}>
                  {projectRoleLabels[role]}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <dl className="roles small">
          {projectRoleSchema.options.map((role) => (
            <div key={role} style={{ display: 'contents' }}>
              <dt>{projectRoleLabels[role]}</dt>
              <dd>{projectRoleDescriptions[role]}</dd>
            </div>
          ))}
        </dl>
      </form>
    </Dialog>
  );
}
