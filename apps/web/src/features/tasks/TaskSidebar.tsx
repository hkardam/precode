import type { Member, TaskDetail, UpdateTaskInput, UserRef } from '@cadence/contracts';
import { Avatar, Button, Chip } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { api, queries, useTaskChange } from '../../lib/api.ts';
import { dueLabel, plural, splitList } from '../../lib/format.ts';
import { showToast } from '../../lib/toast.ts';

export function TaskSidebar({ task }: { task: TaskDetail }) {
  const people = new Map(
    [
      task.creator,
      task.assignee,
      task.reviewer,
      ...task.comments.flatMap((comment) => [comment.author, ...comment.replies.map((reply) => reply.author)]),
      ...task.notes.flatMap((note) => [note.author, ...note.replies.map((reply) => reply.author)]),
    ].map((person) => [person.id, person]),
  );

  return (
    <aside className="gh-side" aria-label="Task details">
      <Detail
        task={task}
        label="Assignee"
        value={<Person name={task.assignee.name} />}
        editor={(save) => (
          <PersonSelect
            label="Assignee"
            projectId={task.project.id}
            value={task.assignee}
            allow={(member) => member.can.write && member.id !== task.reviewer.id}
            describe={(member) => `${member.name} · ${plural(member.openTasks, 'open task')}`}
            onChange={(assigneeId) => save({ assigneeId })}
          />
        )}
      />
      <Detail
        task={task}
        label="Reviewer"
        value={<Person name={task.reviewer.name} />}
        editor={(save) => (
          <PersonSelect
            label="Reviewer"
            projectId={task.project.id}
            value={task.reviewer}
            allow={(member) => member.can.review && member.id !== task.assignee.id}
            describe={(member) => member.name}
            onChange={(reviewerId) => save({ reviewerId })}
          />
        )}
      />
      <Detail
        task={task}
        label="Labels"
        value={
          task.labels.length ? (
            task.labels.map((label) => <Chip key={label}>{label}</Chip>)
          ) : (
            <span className="pc-muted">None yet</span>
          )
        }
        editor={(save) => (
          <SmallForm
            name="labels"
            label="Labels, separated by commas"
            defaultValue={task.labels.join(', ')}
            onSave={(text) => save({ labels: splitList(text) })}
          />
        )}
      />
      <Detail
        task={task}
        label="Due date"
        value={dueLabel(task.dueOn, task.status === 'done')}
        editor={(save) => (
          <SmallForm
            name="dueOn"
            type="date"
            label="Due date"
            defaultValue={task.dueOn ?? ''}
            onSave={(day) => save({ dueOn: day || null })}
          />
        )}
      />
      <Section label="Project">
        <Link to={`/projects/${task.project.id}`}>{task.project.name}</Link>
      </Section>
      {task.sourceUrl && (
        <Section label="Imported from">
          <a href={task.sourceUrl} target="_blank" rel="noreferrer">
            {new URL(task.sourceUrl).hostname}
          </a>
        </Section>
      )}
      {task.repos.length > 0 && (
        <Section label="Repos">
          {task.repos.map((repo) => (
            <Chip key={repo}>{repo}</Chip>
          ))}
        </Section>
      )}
      {task.branch && (
        <Section label="Branch">
          <Chip>{task.branch}</Chip>
          <Button
            variant="ghost"
            size="sm"
            icon="copy"
            aria-label="Copy branch name"
            onClick={() =>
              navigator.clipboard.writeText(task.branch!).then(
                () => showToast('Branch name copied.'),
                () => showToast('The browser blocked copying. Select the name instead.', 'error'),
              )
            }
          />
        </Section>
      )}
      <Section label={plural(people.size, 'participant')}>
        <div className="avstack">
          {[...people.values()].map((person) => (
            <Avatar key={person.id} name={person.name} size="sm" />
          ))}
        </div>
        <span className="visually-hidden">{[...people.values()].map((person) => person.name).join(', ')}</span>
      </Section>
    </aside>
  );
}

function Section({ label, action, children }: { label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="gh-side__sec">
      <div className="gh-side__head">
        <span>{label}</span>
        {action}
      </div>
      <div className="gh-side__body">{children}</div>
    </div>
  );
}

interface DetailProps {
  task: TaskDetail;
  label: string;
  value: ReactNode;
  editor: (save: (input: UpdateTaskInput) => void) => ReactNode;
}

function Detail({ task, label, value, editor }: DetailProps) {
  const change = useTaskChange(task.key);
  const [isEditing, setIsEditing] = useState(false);
  const save = (input: UpdateTaskInput) =>
    change.mutate(() => api.updateTask(task.key, input), { onSuccess: () => setIsEditing(false) });

  return (
    <Section
      label={label}
      action={
        task.can.updateDetails && (
          <Button
            variant="ghost"
            size="sm"
            icon={isEditing ? 'close' : 'edit'}
            aria-label={isEditing ? `Stop editing ${label.toLowerCase()}` : `Edit ${label.toLowerCase()}`}
            onClick={() => setIsEditing(!isEditing)}
          />
        )
      }
    >
      {isEditing ? editor(save) : value}
    </Section>
  );
}

const Person = ({ name }: { name: string }) => (
  <>
    <Avatar name={name} size="sm" />
    <span>{name}</span>
  </>
);

interface PersonSelectProps {
  label: string;
  projectId: string;
  value: UserRef;
  allow: (member: Member) => boolean;
  describe: (member: Member) => string;
  onChange: (id: string) => void;
}

function PersonSelect({ label, projectId, value, allow, describe, onChange }: PersonSelectProps) {
  const members = useQuery(queries.members(projectId));
  if (!members.data) return <span className="pc-muted">{members.isError ? 'Couldn’t load people' : 'Loading…'}</span>;
  return (
    <select
      className="pc-select pc-select--md pc-select--full"
      aria-label={label}
      autoFocus
      value={value.id}
      onChange={(event) => onChange(event.target.value)}
    >
      {!members.data.some((member) => member.id === value.id) && (
        <option value={value.id} disabled>
          {value.name} (left the project)
        </option>
      )}
      {members.data
        .filter((member) => member.id === value.id || allow(member))
        .map((member) => (
          <option key={member.id} value={member.id}>
            {describe(member)}
          </option>
        ))}
    </select>
  );
}

interface SmallFormProps {
  name: string;
  label: string;
  type?: 'text' | 'date';
  defaultValue: string;
  onSave: (value: string) => void;
}

function SmallForm({ name, label, type = 'text', defaultValue, onSave }: SmallFormProps) {
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    onSave(String(new FormData(event.currentTarget).get(name)));
  }
  return (
    <form className="side-form" onSubmit={onSubmit}>
      <input className="pc-input" name={name} type={type} aria-label={label} defaultValue={defaultValue} autoFocus />
      <Button type="submit" size="sm">
        Save
      </Button>
    </form>
  );
}
