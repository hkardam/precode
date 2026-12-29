import { ApiError, openChangeRequests, type TaskDetail } from '@cadence/contracts';
import { Avatar, Button, EmptyState, Field, Segmented } from '@cadence/ui';
import { useQuery } from '@tanstack/react-query';
import { useRef, useState, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Link, useParams } from 'react-router';
import { api, queries, useTaskChange } from '../../lib/api.ts';
import { plural, timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { MarkdownField, MarkdownText } from '../../lib/markdown/index.tsx';
import { StatusBadge } from '../../lib/status.tsx';
import { sectionElementId } from '../solutions/PadFrame.tsx';
import { SolutionPad } from '../solutions/SolutionPad.tsx';
import { CommentBox, Timeline } from './Timeline.tsx';
import { ReviewBox } from './ReviewBox.tsx';
import { reviewItems } from './review-items.ts';
import { ReviewPanel } from './ReviewPanel.tsx';
import { useTaskView } from './task-view.ts';
import { TaskSidebar } from './TaskSidebar.tsx';
import { ViewMenu } from './ViewMenu.tsx';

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
  const { view, toggle } = useTaskView();
  /** On screens too narrow for two columns, the split view shows one side at a time. */
  const [side, setSide] = useState<'task' | 'review'>('task');
  const saveRef = useRef<(() => Promise<number>) | null>(null);
  const saveFirst = () => saveRef.current?.() ?? Promise.resolve(task.version);

  function showSection(sectionId: string) {
    // It has to be on screen before it can be scrolled to.
    flushSync(() => setSide('task'));
    const section = document.getElementById(sectionElementId(sectionId));
    if (!section) return;
    section.scrollIntoView({ block: 'start' });
    section.focus({ preventScroll: true });
    section.classList.remove('sec--found');
    // Reading the size lets the highlight start again.
    void section.offsetWidth;
    section.classList.add('sec--found');
  }

  const open = task.notes.filter((note) => !note.resolved).length + openChangeRequests(task).length;
  const facts = [
    plural(task.comments.length, 'comment'),
    plural(task.sections.length, 'section'),
    ...(open ? [plural(open, 'open review item')] : []),
  ];
  const layout = [
    'gh',
    view.isPinned && 'gh--pinned',
    view.isSplit && 'gh--split',
    view.isSplit && side === 'review' && 'gh--review',
  ].filter(Boolean);

  return (
    <>
      <title>{`${task.key} ${task.title} · Cadence`}</title>
      <nav className="crumb" aria-label="Breadcrumb">
        <Link to="/projects">Projects</Link>
        <span>/</span>
        <Link to={`/projects/${task.project.id}/issues`}>{task.project.name}</Link>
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
          <span className="pc-spacer" />
          <ViewMenu view={view} toggle={toggle} />
        </div>
      </header>
      {view.isPinned && <ReviewBox task={task} saveFirst={saveFirst} isPinned />}
      {view.isSplit && (
        <div className="split-tabs">
          <Segmented
            label="Show"
            value={side}
            onChange={setSide}
            options={[
              { value: 'task', label: 'Task' },
              { value: 'review', label: `Review · ${reviewItems(task).open.length} open` },
            ]}
          />
        </div>
      )}
      <div className={layout.join(' ')}>
        {/* Turning the split view on or off must not rebuild the solution: someone may be writing in it. */}
        {view.isSplit && <TaskSidebar task={task} />}
        <div className="tl">
          <Description task={task} />
          <div className="tl-pin">
            <SolutionPad task={task} showNotes={!view.isSplit || view.repeatsNotes} saveRef={saveRef} />
          </div>
          <Timeline task={task} hasLog={view.hasLog} />
          {!view.isPinned && (
            <div className="tl-item tl-review">
              <ReviewBox task={task} saveFirst={saveFirst} />
            </div>
          )}
          <CommentBox task={task} />
        </div>
        {view.isSplit ? (
          <ReviewPanel
            task={task}
            saveFirst={task.can.editSolution ? saveFirst : undefined}
            onShowSection={showSection}
          />
        ) : (
          <TaskSidebar task={task} />
        )}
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
              <MarkdownField
                name="description"
                label="Description"
                defaultValue={task.description}
                projectId={task.project.id}
              />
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
            <MarkdownText text={task.description} />
          ) : (
            <p className="pc-muted">No description yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
