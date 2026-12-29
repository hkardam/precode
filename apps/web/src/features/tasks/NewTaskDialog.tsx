import { rhythmSchema, type CreateTaskInput, type Project, type Tag } from '@cadence/contracts';
import { Button, Dialog, Field } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { api, messageOf, queries, storeTask } from '../../lib/api.ts';
import { isoDay, plural } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { MarkdownField } from '../../lib/markdown/index.tsx';
import { showToast } from '../../lib/toast.ts';
import { useMe } from '../auth/useMe.ts';
import { RhythmSelect } from './RhythmSelect.tsx';
import { TagPicker } from './TagPicker.tsx';

export function NewTaskDialog({ projectId, onClose }: { projectId?: string; onClose: () => void }) {
  const client = useQueryClient();
  const navigate = useNavigate();
  const projects = useQuery(queries.projects());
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
        {(all) => (
          <NewTaskForm
            projects={all.filter((project) => project.can.createTasks)}
            projectId={projectId}
            onCreate={create.mutate}
          />
        )}
      </Loaded>
    </Dialog>
  );
}

interface NewTaskFormProps {
  projects: Project[];
  projectId?: string;
  onCreate: (input: CreateTaskInput) => void;
}

function NewTaskForm({ projects, projectId: preset, onCreate }: NewTaskFormProps) {
  const me = useMe();
  const [projectId, setProjectId] = useState(projects.find((p) => p.id === preset)?.id ?? projects[0]?.id ?? '');
  const [assigneeId, setAssigneeId] = useState('');
  const [tags, setTags] = useState<Tag[]>([]);
  /** Null until someone chooses, so it can start as the person creating the task. */
  const [chosenReviewerId, setReviewerId] = useState<string | null>(null);
  const project = projects.find(({ id }) => id === projectId);
  const people = useQuery({ ...queries.members(projectId), enabled: project !== undefined });

  if (!project) return <p>Create a project first. Every task belongs to one.</p>;

  const members = people.data ?? [];
  const reviewerId = chosenReviewerId ?? members.find((member) => member.id === me.id && member.can.review)?.id ?? '';
  const assignees = members.filter((member) => member.can.write && member.id !== reviewerId);
  const reviewers = members.filter((member) => member.can.review && member.id !== assigneeId);
  const isAlone = people.isSuccess && members.filter((member) => member.can.write).length < 2;

  function chooseProject(id: string) {
    setProjectId(id);
    // The people and tags belong to the previous project.
    setTags([]);
    setAssigneeId('');
    setReviewerId(null);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const rhythm = form.get('rhythm');
    onCreate({
      title: String(form.get('title')),
      description: String(form.get('description')),
      projectId,
      assigneeId,
      reviewerId,
      dueOn: String(form.get('dueOn')) || null,
      tags: tags.map(({ name }) => name),
      ...(rhythm && { rhythm: rhythmSchema.parse(rhythm) }),
      repos: form.getAll('repos').map(String),
    });
  }

  return (
    <form id="new-task" className="stack-sm" onSubmit={onSubmit}>
      <Field label="Title">
        <input className="pc-input" name="title" required maxLength={200} placeholder="What needs a solution?" autoFocus />
      </Field>
      <MarkdownField
        name="description"
        label="Description"
        placeholder="The problem, the constraints, and what a good solution covers. Type @ for people, # for tasks."
        projectId={projectId}
      />
      <div className="field-row">
        <Field label="Project">
          <select className="pc-select pc-select--md" value={projectId} onChange={(e) => chooseProject(e.target.value)}>
            {projects.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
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
                {member.name} · {plural(member.openTasks, 'open task')}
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
      {people.isError && (
        <p className="form-error" role="alert">
          {messageOf(people.error)}
        </p>
      )}
      {isAlone && (
        <p className="notice" role="status">
          A task needs two people: one writes the solution and another approves it.{' '}
          {project.can.manage ? (
            <Link to={`/projects/${project.id}`}>Add someone to {project.name}</Link>
          ) : (
            `Ask a maintainer to add someone to ${project.name}.`
          )}
        </p>
      )}
      {project.repos.length > 0 && (
        <fieldset className="field checks-field" key={projectId}>
          <legend>Repos</legend>
          <div className="checks">
            {project.repos.map((repo) => (
              <label key={repo}>
                <input type="checkbox" name="repos" value={repo} />
                <span className="pc-mono small">{repo}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {project.isCadenceOn && (
        <Field label="Rhythm" hint="Decides when work on the task may start.">
          <RhythmSelect key={projectId} name="rhythm" defaultValue="review" />
        </Field>
      )}
      <fieldset className="field checks-field">
        <legend>Tags</legend>
        <TagPicker project={project} value={tags} onChange={setTags} />
      </fieldset>
    </form>
  );
}
