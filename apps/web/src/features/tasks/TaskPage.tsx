import { ApiError, type TaskDetail } from '@cadence/contracts';
import { Avatar, Button, EmptyState, Field } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { api, queries, useTaskChange } from '../../lib/api.ts';
import { plural, timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { RichText } from '../../lib/RichText.tsx';
import { StatusBadge } from '../../lib/status.tsx';
import { SolutionPad } from '../solutions/SolutionPad.tsx';
import { CommentBox, Timeline } from './Timeline.tsx';
import { ReviewBox } from './ReviewBox.tsx';
import { TaskSidebar } from './TaskSidebar.tsx';

export function TaskPage() {
  const { key = '' } = useParams();
  const task = useQuery(queries.task(key));
  if (task.error instanceof ApiError && task.error.status === 404) {
    return (
      <div className="pc-card">
        <title>Task not found · Cadence</title>
        <EmptyState title={`There is no task ${key}`}>
          <Link to="/tasks">Back to tasks</Link>
        </EmptyState>
      </div>
    );
  }
  // Keyed by task, so an open editor never carries text from one task to another.
  return <Loaded query={task}>{(data) => <TaskView key={data.key} task={data} />}</Loaded>;
}

function TaskView({ task }: { task: TaskDetail }) {
  const openNotes = task.notes.filter((note) => !note.resolved).length;
  const facts = [
    plural(task.comments.length, 'comment'),
    plural(task.sections.length, 'section'),
    ...(openNotes ? [plural(openNotes, 'open review note')] : []),
  ];
  return (
    <>
      <title>{`${task.key} ${task.title} · Cadence`}</title>
      <nav className="crumb" aria-label="Breadcrumb">
        <Link to="/projects">Projects</Link>
        <span>/</span>
        <Link to={`/tasks?project=${task.project.id}`}>{task.project.name}</Link>
        <span>/</span>
        <span className="pc-mono">{task.key}</span>
      </nav>
      <header className="gh-header">
        <h1>
          {task.title} <span className="gh-num">{task.key}</span>
        </h1>
        <div className="gh-meta">
          <StatusBadge status={task.status} className="gh-state" />
          <span>
            <b>{task.creator.name}</b> opened this task {timeAgo(task.createdAt)} · {facts.join(' · ')}
          </span>
        </div>
      </header>
      <div className="gh">
        <div className="tl">
          <Description task={task} />
          <div className="tl-pin">
            <SolutionPad task={task} />
          </div>
          <Timeline task={task} />
          <div className="tl-item tl-review">
            <ReviewBox task={task} />
          </div>
          <CommentBox task={task} />
        </div>
        <TaskSidebar task={task} />
      </div>
    </>
  );
}

function Description({ task }: { task: TaskDetail }) {
  const change = useTaskChange(task.key);
  const [isEditing, setIsEditing] = useState(false);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input = { title: String(form.get('title')), description: String(form.get('description')) };
    change.mutate(() => api.updateTask(task.key, input), { onSuccess: () => setIsEditing(false) });
  }

  return (
    <div className="tl-item tl-comment">
      <Avatar name={task.creator.name} />
      <div className="gh-card">
        <div className="gh-card__head">
          <b>{task.creator.name}</b>
          <span className="pc-muted">opened {timeAgo(task.createdAt)}</span>
          <span className="pc-spacer" />
          <span className="gh-role">Creator</span>
          {task.can.updateDetails && !isEditing && (
            <Button
              variant="ghost"
              size="sm"
              icon="edit"
              aria-label="Edit title and description"
              onClick={() => setIsEditing(true)}
            />
          )}
        </div>
        <div className="gh-card__body">
          {isEditing ? (
            <form className="stack-sm" onSubmit={onSubmit}>
              <Field label="Title">
                <input className="pc-input" name="title" required maxLength={200} defaultValue={task.title} autoFocus />
              </Field>
              <Field label="Description">
                <textarea className="pc-textarea" name="description" defaultValue={task.description} />
              </Field>
              <div className="pc-row-flex">
                <span className="pc-spacer" />
                <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)}>
                  Cancel
                </Button>
                <Button type="submit" size="sm" disabled={change.isPending}>
                  Save
                </Button>
              </div>
            </form>
          ) : task.description ? (
            <RichText text={task.description} />
          ) : (
            <p className="pc-muted">No description yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
