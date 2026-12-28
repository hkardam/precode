import type { CreateProjectInput } from '@cadence/contracts';
import { Button, Dialog, Field } from '@cadence/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { splitList } from '../../lib/format.ts';
import { showToast } from '../../lib/toast.ts';

export function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const create = useMutation({
    mutationFn: (input: CreateProjectInput) => api.createProject(input),
    onSuccess: async (project) => {
      await client.invalidateQueries({ queryKey: queries.projects().queryKey });
      showToast(`Created ${project.name}. Add the people you work with next.`);
      onClose();
      void navigate(`/projects/${project.id}`);
    },
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      name: String(form.get('name')),
      client: String(form.get('client')),
      description: String(form.get('description')),
      repos: splitList(String(form.get('repos'))),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    });
  }

  return (
    <Dialog
      title="New project"
      onClose={onClose}
      actions={
        <>
          {create.isError && (
            <p className="form-error" role="alert">
              {messageOf(create.error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="new-project" variant="primary" disabled={create.isPending}>
            {create.isPending ? 'Creating…' : 'Create project'}
          </Button>
        </>
      }
    >
      <form id="new-project" className="stack-sm" onSubmit={onSubmit}>
        <div className="field-row">
          <Field label="Name">
            <input className="pc-input" name="name" required maxLength={120} autoFocus />
          </Field>
          <Field label="Client">
            <input className="pc-input" name="client" maxLength={120} />
          </Field>
        </div>
        <Field label="Description">
          <textarea className="pc-textarea" name="description" maxLength={2000} />
        </Field>
        <Field label="Repos" hint="Separate repos with commas.">
          <input className="pc-input" name="repos" placeholder="delivery-web, delivery-api" />
        </Field>
      </form>
    </Dialog>
  );
}
