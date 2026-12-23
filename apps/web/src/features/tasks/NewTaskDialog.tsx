import type { CreateTaskInput, Member, Project } from '@precode/contracts';
import { Button, Dialog, Field } from '@precode/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { api, messageOf, queries, storeTask } from '../../lib/api.ts';
import { isoDay, splitList } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import { canLead, useMe } from '../auth/useMe.ts';

export function NewTaskDialog({ projectId, onClose }: { projectId?: string; onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const projects = useQuery(queries.projects());
  const members = useQuery(queries.members());
  const create = useMutation({
    mutationFn: (input: CreateTaskInput) => api.createTask(input),
    onSuccess: (task) => {
      storeTask(client, task);
      showToast(`Created ${task.key} and assigned ${task.assignee.name}.`);
      onClose();
      void navigate(`/tasks/${task.key}`);
    },
  });

  return (
    <Dialog
      title="New task"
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
          <Button type="submit" form="new-task" variant="primary" disabled={create.isPending || !projects.data?.length}>
            {create.isPending ? 'Creating…' : 'Create task'}
          </Button>
        </>
      }
    >
      <Loaded query={projects}>
        {(allProjects) => (
          <Loaded query={members}>
            {(allMembers) => (
              <NewTaskForm projects={allProjects} members={allMembers} projectId={projectId} onCreate={create.mutate} />
            )}
          </Loaded>
        )}
      </Loaded>
    </Dialog>
  );
}

interface NewTaskFormProps {
  projects: Project[];
  members: Member[];
  projectId?: string;
  onCreate: (input: CreateTaskInput) => void;
}

function NewTaskForm({ projects, members, projectId: preset, onCreate }: NewTaskFormProps) {
  const me = useMe();
  const [projectId, setProjectId] = useState(projects.find((p) => p.id === preset)?.id ?? projects[0]?.id ?? '');
  const [assigneeId, setAssigneeId] = useState('');
  const [reviewerId, setReviewerId] = useState(canLead(me) ? me.id : '');
  const repos = projects.find((project) => project.id === projectId)?.repos ?? [];

  const assignees = members.filter((member) => member.role !== 'guest' && member.id !== reviewerId);
  const reviewers = members.filter((m) => (m.role === 'admin' || m.role === 'lead') && m.id !== assigneeId);

  if (!projects.length) return <p>Create a project first. Every task belongs to one.</p>;

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onCreate({
      title: String(form.get('title')),
      description: String(form.get('description')),
      projectId,
      assigneeId,
      reviewerId,
      dueOn: String(form.get('dueOn')) || null,
      labels: splitList(String(form.get('labels'))),
      repos: form.getAll('repos').map(String),
    });
  }

  return (
    <form id="new-task" className="stack-sm" onSubmit={onSubmit}>
      <Field label="Title">
        <input className="pc-input" name="title" required maxLength={200} placeholder="What needs a solution?" autoFocus />
      </Field>
      <Field label="Description">
        <textarea
          className="pc-textarea"
          name="description"
          placeholder="The problem, the constraints, and what a good solution covers."
        />
      </Field>
      <div className="field-row">
        <Field label="Project">
          <select className="pc-select pc-select--md" value={projectId} onChange={(e) => setProjectId(e.target.value)}>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Due">
          <input
            className="pc-input"
            type="date"
            name="dueOn"
            defaultValue={isoDay(new Date(Date.now() + 5 * 86_400_000))}
          />
        </Field>
      </div>
      <div className="field-row">
        <Field label="Assignee">
          <select
            className="pc-select pc-select--md"
            required
            value={assigneeId}
            onChange={(e) => setAssigneeId(e.target.value)}
          >
            <option value="">Choose who writes it</option>
            {assignees.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name} · {member.openTasks} of {member.capacity} open
              </option>
            ))}
          </select>
        </Field>
        <Field label="Reviewer">
          <select
            className="pc-select pc-select--md"
            required
            value={reviewerId}
            onChange={(e) => setReviewerId(e.target.value)}
          >
            <option value="">Choose who approves it</option>
            {reviewers.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {repos.length > 0 && (
        <fieldset className="field checks-field" key={projectId}>
          <legend>Repos</legend>
          <div className="checks">
            {repos.map((repo) => (
              <label key={repo}>
                <input type="checkbox" name="repos" value={repo} />
                <span className="pc-mono small">{repo}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <Field label="Labels" hint="Separate labels with commas.">
        <input className="pc-input" name="labels" placeholder="agent-ready, security" />
      </Field>
    </form>
  );
}
