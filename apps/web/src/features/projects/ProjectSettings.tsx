import type { Project, UpdateProjectInput } from '@cadence/contracts';
import { Button, Dialog, EmptyState, Field } from '@cadence/ui';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { plural } from '../../lib/format.ts';
import { showToast } from '../../lib/toast.ts';
import { MaintainersOnly } from './MaintainersOnly.tsx';
import { PromptsCard } from './PromptsCard.tsx';
import { useProject } from './useProject.ts';

export function ProjectSettings() {
  const project = useProject();
  return (
    <MaintainersOnly>
      <title>{`Settings · ${project.name} · Cadence`}</title>
      <DetailsCard project={project} />
      <ReposCard project={project} />
      <PromptsCard project={project} />
      <DangerCard project={project} />
    </MaintainersOnly>
  );
}

function useProjectUpdate(project: Project) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdateProjectInput) => {
      await api.updateProject(project.id, input);
      // Tasks show the project's name too.
      await client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    },
  });
}

function DetailsCard({ project }: { project: Project }) {
  const update = useProjectUpdate(project);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    update.mutate(
      {
        name: String(form.get('name')),
        client: String(form.get('client')),
        description: String(form.get('description')),
      },
      { onSuccess: () => showToast('Project details saved.') },
    );
  }

  return (
    <section className="pc-card" aria-labelledby="details-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="details-title">
          Details
        </h2>
      </div>
      <form className="pc-card__body stack-sm" onSubmit={onSubmit}>
        <div className="field-row">
          <Field label="Name">
            <input className="pc-input" name="name" required maxLength={120} defaultValue={project.name} />
          </Field>
          <Field label="Client">
            <input className="pc-input" name="client" maxLength={120} defaultValue={project.client} />
          </Field>
        </div>
        <Field label="Description">
          <textarea className="pc-textarea" name="description" maxLength={2000} defaultValue={project.description} />
        </Field>
        {update.isError && (
          <p className="form-error" role="alert">
            {messageOf(update.error)}
          </p>
        )}
        <div>
          <Button type="submit" variant="primary" disabled={update.isPending}>
            {update.isPending ? 'Saving…' : 'Save details'}
          </Button>
        </div>
      </form>
    </section>
  );
}

function ReposCard({ project }: { project: Project }) {
  const update = useProjectUpdate(project);
  const [name, setName] = useState('');

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    update.mutate({ repos: [...project.repos, name.trim()] }, { onSuccess: () => setName('') });
  }

  return (
    <section className="pc-card" aria-labelledby="repos-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="repos-title">
          Repos
        </h2>
      </div>
      {project.repos.length ? (
        <ul className="pc-list">
          {project.repos.map((repo) => (
            <li key={repo} className="pc-list__row person">
              <span className="pc-list__main pc-mono person__email">{repo}</span>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Remove ${repo}`}
                disabled={update.isPending}
                onClick={() => update.mutate({ repos: project.repos.filter((other) => other !== repo) })}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No repos">Add the repos this project’s tasks can cover.</EmptyState>
      )}
      <form className="pc-card__foot repo-form" onSubmit={onSubmit}>
        <input
          className="pc-input"
          aria-label="Repo name"
          placeholder="delivery-web"
          required
          maxLength={120}
          pattern=".*\S.*"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Button type="submit" disabled={update.isPending}>
          Add repo
        </Button>
        <span className="small pc-muted">Removing one here never touches the repo itself.</span>
        {update.isError && (
          <p className="form-error" role="alert">
            {messageOf(update.error)}
          </p>
        )}
      </form>
    </section>
  );
}

function DangerCard({ project }: { project: Project }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const [asking, setAsking] = useState<'tasks' | 'project' | null>(null);
  const total = Object.values(project.taskCounts).reduce((sum, count) => sum + count, 0);

  const forget = async () => {
    client.removeQueries({ queryKey: ['task'] });
    await client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
  };

  async function removeTasks(confirmName: string) {
    const { removed } = await api.removeAllTasks(project.id, { confirmName });
    showToast(`Removed ${plural(removed, 'issue')}.`);
    setAsking(null);
    await forget();
  }

  async function removeProject(confirmName: string) {
    await api.deleteProject(project.id, { confirmName });
    showToast(`Deleted ${project.name}.`);
    await navigate('/projects');
    for (const queryKey of [['documents', project.id], ['boards'], ['members', project.id], ['integrations', project.id], ['prompts', project.id], ['activity', project.id]]) {
      client.removeQueries({ queryKey });
    }
    client.setQueryData(queries.projects().queryKey, (all) => all?.filter(({ id }) => id !== project.id));
    await forget();
  }

  return (
    <section className="pc-card danger" aria-labelledby="danger-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="danger-title">
          Danger zone
        </h2>
      </div>
      <ul className="pc-list">
        <li className="pc-list__row person">
          <div className="pc-list__main">
            <div className="body-strong">Remove all issues</div>
            <div className="small pc-muted">Starts the project over. People, documents, whiteboards, settings and integrations stay.</div>
          </div>
          <Button variant="danger" disabled={!total} onClick={() => setAsking('tasks')}>
            Remove all issues
          </Button>
        </li>
        <li className="pc-list__row person">
          <div className="pc-list__main">
            <div className="body-strong">Delete this project</div>
            <div className="small pc-muted">Removes it for everyone, with everything in it.</div>
          </div>
          <Button variant="danger" onClick={() => setAsking('project')}>
            Delete project
          </Button>
        </li>
      </ul>
      {asking === 'tasks' && (
        <ConfirmDialog
          title={`Remove all issues from ${project.name}?`}
          action={`Remove ${plural(total, 'issue')}`}
          project={project}
          onConfirm={removeTasks}
          onClose={() => setAsking(null)}
        >
          This permanently deletes {plural(total, 'issue')}, with their solutions, comments and activity.
        </ConfirmDialog>
      )}
      {asking === 'project' && (
        <ConfirmDialog
          title={`Delete ${project.name}?`}
          action="Delete project"
          project={project}
          onConfirm={removeProject}
          onClose={() => setAsking(null)}
        >
          This permanently deletes the project, {plural(total, 'issue')}, all documents and whiteboards, and its integrations for everyone. Your repos and
          connected services are not touched.
        </ConfirmDialog>
      )}
    </section>
  );
}

interface ConfirmDialogProps {
  title: string;
  action: string;
  project: Project;
  onConfirm: (confirmName: string) => Promise<void>;
  onClose: () => void;
  children: ReactNode;
}

/** Asks for the project's name, so nobody deletes one by pressing a button too quickly. */
function ConfirmDialog({ title, action, project, onConfirm, onClose, children }: ConfirmDialogProps) {
  const [name, setName] = useState('');
  const run = useMutation({ mutationFn: onConfirm });
  return (
    <Dialog
      title={title}
      onClose={onClose}
      actions={
        <>
          {run.isError && (
            <p className="form-error" role="alert">
              {messageOf(run.error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="confirm"
            variant="danger"
            disabled={name.trim() !== project.name || run.isPending}
          >
            {action}
          </Button>
        </>
      }
    >
      <form
        id="confirm"
        className="stack-sm"
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim() === project.name) run.mutate(name);
        }}
      >
        <p>{children} It can’t be undone.</p>
        <Field label={`Type “${project.name}” to confirm`}>
          <input
            className="pc-input"
            autoFocus
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
      </form>
    </Dialog>
  );
}
