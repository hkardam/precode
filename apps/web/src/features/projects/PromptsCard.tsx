import type { Project, ProjectPrompts } from '@cadence/contracts';
import { Button, Field } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, messageOf, queries } from '../../lib/api.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';

const fields: { name: keyof ProjectPrompts; label: string; hint: string; placeholder: string }[] = [
  {
    name: 'personality',
    label: 'Personality',
    hint: 'How Cadence comes across in this project.',
    placeholder: 'Friendly and direct. Prefers short sentences and plain words.',
  },
  {
    name: 'replies',
    label: 'Summaries and issue replies',
    hint: 'How it sums things up, and answers in the discussion of an issue.',
    placeholder: 'Start with the decision, then list open questions. No more than five bullets.',
  },
  {
    name: 'protocol',
    label: 'Protocol',
    hint: 'Rules it always has to keep to.',
    placeholder: 'Never promise a delivery date. Point to the approved solution before suggesting code.',
  },
];

export function PromptsCard({ project }: { project: Project }) {
  const prompts = useQuery(queries.projectPrompts(project.id));
  return (
    <section className="pc-card" aria-labelledby="prompts-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="prompts-title">
          Cadence
        </h2>
      </div>
      <Loaded query={prompts}>{(saved) => <PromptsForm project={project} saved={saved} />}</Loaded>
    </section>
  );
}

function PromptsForm({ project, saved }: { project: Project; saved: ProjectPrompts }) {
  const client = useQueryClient();
  const [prompts, setPrompts] = useState(saved);
  const isChanged = fields.some(({ name }) => prompts[name].trim() !== saved[name]);
  const save = useMutation({
    mutationFn: () => api.updateProjectPrompts(project.id, prompts),
    onSuccess: (result) => {
      client.setQueryData(queries.projectPrompts(project.id).queryKey, result);
      showToast('Cadence settings saved.');
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    save.mutate();
  }

  return (
    <form className="pc-card__body stack-sm" onSubmit={onSubmit}>
      <p className="notice">These prompts are saved for the project, but Cadence doesn’t follow them yet.</p>
      {fields.map(({ name, label, hint, placeholder }) => (
        <Field key={name} label={label} hint={hint}>
          <textarea
            className="pc-textarea prompt-field"
            maxLength={10_000}
            placeholder={placeholder}
            value={prompts[name]}
            onChange={(event) => setPrompts({ ...prompts, [name]: event.target.value })}
          />
        </Field>
      ))}
      {save.isError && (
        <p className="form-error" role="alert">
          {messageOf(save.error)}
        </p>
      )}
      <div>
        <Button type="submit" variant="primary" disabled={!isChanged || save.isPending}>
          {save.isPending ? 'Saving…' : 'Save Cadence settings'}
        </Button>
      </div>
    </form>
  );
}
