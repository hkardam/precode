import { statusLabels, taskStatusSchema, type CreateProjectInput, type Project } from '@precode/contracts';
import { Button, Chip, Dialog, EmptyState, Field } from '@precode/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { api, messageOf, queries } from '../../lib/api.ts';
import { plural, splitList } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { canLead, useMe } from '../auth/useMe.ts';

export function ProjectsPage() {
  const me = useMe();
  const projects = useQuery(queries.projects());
  const [isCreating, setIsCreating] = useState(false);
  return (
    <>
      <title>Projects · PreCode</title>
      <div className="pc-pagehead">
        <h1>Projects</h1>
        <span className="pc-spacer" />
        {canLead(me) && (
          <Button variant="primary" icon="plus" onClick={() => setIsCreating(true)}>
            New project
          </Button>
        )}
      </div>
      <Loaded query={projects}>
        {(list) =>
          list.length ? (
            <div className="proj-grid">
              {list.map((project) => (
                <ProjectCard key={project.id} project={project} />
              ))}
            </div>
          ) : (
            <div className="pc-card">
              <EmptyState title="No projects yet">An admin or a lead can create the first one.</EmptyState>
            </div>
          )
        }
      </Loaded>
      {isCreating && <NewProjectDialog onClose={() => setIsCreating(false)} />}
    </>
  );
}

function ProjectCard({ project }: { project: Project }) {
  const counts = taskStatusSchema.options.map((status) => ({ status, total: project.taskCounts[status] ?? 0 }));
  const total = counts.reduce((sum, count) => sum + count.total, 0);
  const done = project.taskCounts.done ?? 0;
  const breakdown = counts
    .filter((count) => count.total)
    .map((count) => `${count.total} ${statusLabels[count.status].toLowerCase()}`)
    .join(', ');
  return (
    <article className="pc-card proj">
      <div>
        <h2 className="pc-card__title">
          <Link className="cover-link" to={`/tasks?project=${project.id}`}>
            {project.name}
          </Link>
        </h2>
        {project.client && <div className="small pc-muted">{project.client}</div>}
      </div>
      {project.description && <p className="pc-muted">{project.description}</p>}
      <div className="proj__foot">
        <div className="bar" role="img" aria-label={breakdown || 'No tasks'}>
          {counts
            .filter((count) => count.total)
            .map((count) => (
              <span key={count.status} className={`bar__${count.status}`} style={{ flexGrow: count.total }} />
            ))}
        </div>
        <div className="small pc-muted">
          {total ? `${plural(total - done, 'open task')} · ${done} done` : 'No tasks yet'}
        </div>
        {project.repos.length > 0 && (
          <div className="chips">
            {project.repos.map((repo) => (
              <Chip key={repo}>{repo}</Chip>
            ))}
          </div>
        )}
      </div>
    </article>
  );
}

function NewProjectDialog({ onClose }: { onClose: () => void }) {
  const client = useQueryClient();
  const create = useMutation({
    mutationFn: (input: CreateProjectInput) => api.createProject(input),
    onSuccess: (project) => {
      void client.invalidateQueries({ queryKey: queries.projects().queryKey });
      showToast(`Created ${project.name}.`);
      onClose();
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
