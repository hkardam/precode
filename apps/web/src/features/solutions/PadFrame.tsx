import { sectionTypeLabels, type Note, type Section, type TaskDetail } from '@cadence/contracts';
import { Avatar, Badge, Button, Icon } from '@cadence/ui';
import { useState, type ReactNode } from 'react';
import { clockTime, plural, timeAgo } from '../../lib/format.ts';
import { StatusBadge } from '../../lib/status.tsx';
import { NoteCard } from './Notes.tsx';
import { sectionTypes } from './section-types.ts';

export const sectionElementId = (sectionId: string) => `section-${sectionId}`;

export interface PadFrameProps {
  task: TaskDetail;
  /** Replaces the "last edited" time while writing. */
  saveStatus?: ReactNode;
  banner?: ReactNode;
  footer?: ReactNode;
  /** Goes below everything else in the box. */
  after?: ReactNode;
  children: ReactNode;
}

export function PadFrame({ task, saveStatus, banner, footer, after, children }: PadFrameProps) {
  const [isFull, setIsFull] = useState(false);
  const open = task.notes.filter((note) => !note.resolved).length;
  const resolved = task.notes.length - open;
  return (
    <section className={isFull ? 'pad pad--full' : 'pad'} aria-label="Solution">
      <div className="pad__bar">
        <Icon name="pin" />
        <span className="body-strong">Solution</span>
        <span className="pc-spacer" />
        <Button variant="ghost" size="sm" icon={isFull ? 'collapse' : 'expand'} onClick={() => setIsFull(!isFull)}>
          {isFull ? 'Exit full screen' : 'Full screen'}
        </Button>
      </div>
      {banner}
      <div className="pad__page">
        <h2 className="pad__title">{task.title}</h2>
        <dl className="props">
          <dt>
            <Icon name="people" />
            Author
          </dt>
          <dd>
            <Avatar name={task.assignee.name} size="sm" />
            {task.assignee.name}
          </dd>
          <dt>
            <Icon name="check" />
            Reviewer
          </dt>
          <dd>
            <Avatar name={task.reviewer.name} size="sm" />
            {task.reviewer.name}
          </dd>
          <dt>
            <Icon name="status" />
            Status
          </dt>
          <dd>
            <StatusBadge status={task.status} />
          </dd>
          <dt>
            <Icon name="question" />
            Review notes
          </dt>
          <dd>
            <span>
              {open ? <b>{open} open</b> : 'None open'}
              {resolved > 0 && ` · ${resolved} resolved`}
            </span>
          </dd>
          <dt>
            <Icon name="edit" />
            Last edited
          </dt>
          <dd>
            {saveStatus ?? (task.savedAt ? `${timeAgo(task.savedAt)} · ${clockTime(task.savedAt)}` : 'Not started')}
          </dd>
        </dl>
        <div className="pad__secs">{children}</div>
      </div>
      {footer && <div className="pad__foot">{footer}</div>}
      {after}
    </section>
  );
}

export function SectionTag({ section, notes }: { section: Section; notes: Note[] }) {
  const open = notes.filter((note) => note.sectionId === section.id && !note.resolved);
  const questions = open.filter((note) => note.kind === 'question').length;
  const suggestions = open.length - questions;
  return (
    <>
      <span className="sec__type">
        <Icon name={sectionTypes[section.type].icon} />
        {sectionTypeLabels[section.type]}
      </span>
      {questions > 0 && <Badge tone="review">{plural(questions, 'question')}</Badge>}
      {suggestions > 0 && <Badge tone="pending">{plural(suggestions, 'suggestion')}</Badge>}
    </>
  );
}

interface SectionNotesProps {
  task: TaskDetail;
  sectionId: string;
  showNotes: boolean;
  saveFirst?: () => Promise<number>;
  children?: ReactNode;
}

export function SectionNotes({ task, sectionId, showNotes, saveFirst, children }: SectionNotesProps) {
  const notes = showNotes ? task.notes.filter((note) => note.sectionId === sectionId) : [];
  if (!notes.length && !children) return null;
  return (
    <div className="notes">
      {notes.map((note) => (
        <NoteCard key={note.id} task={task} note={note} saveFirst={saveFirst} />
      ))}
      {children}
    </div>
  );
}

/** Notes whose section was deleted still need an answer, so they are kept in view. */
export function OrphanedNotes({ task, sections }: { task: TaskDetail; sections: Section[] }) {
  const orphans = task.notes.filter((note) => !sections.some((section) => section.id === note.sectionId));
  if (!orphans.length) return null;
  return (
    <section className="sec" aria-label="Notes on removed sections">
      <div className="sec__main">
        <h3 className="sec__title">Notes on removed sections</h3>
        <div className="notes">
          {orphans.map((note) => (
            <div key={note.id} className="stack-sm">
              <span className="hint">On “{note.sectionTitle}”</span>
              <NoteCard task={task} note={note} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
