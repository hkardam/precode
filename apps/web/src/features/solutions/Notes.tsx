import { sectionText, type Note, type NoteKind, type Section, type TaskDetail } from '@cadence/contracts';
import { Avatar, Badge, Button, Field, Icon } from '@cadence/ui';
import { useState, type FormEvent } from 'react';
import { api, useTaskChange } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { MarkdownField, MarkdownText } from '../../lib/markdown/index.tsx';
import { showToast } from '../../lib/toast.ts';
import { Thread } from '../discussion/Thread.tsx';

const kinds = {
  question: { label: 'Question', tone: 'review' },
  suggestion: { label: 'Suggestion', tone: 'pending' },
} as const;

export interface NoteCardProps {
  task: TaskDetail;
  note: Note;
  /** Given while editing, so unsaved text reaches the server before a suggestion is applied to it. */
  saveFirst?: () => Promise<number>;
}

export function NoteCard({ task, note, saveFirst }: NoteCardProps) {
  const change = useTaskChange(task.key);
  const [isExpanded, setIsExpanded] = useState(false);
  const { label, tone } = kinds[note.kind];

  if (note.resolved && !isExpanded) {
    return (
      <button type="button" className="note-resolved" onClick={() => setIsExpanded(true)}>
        <Icon name="check" />
        <span>
          <b>{label}</b> from {note.author.name} {note.resolved}
        </span>
        <span className="pc-spacer" />
        <span className="small">Show</span>
      </button>
    );
  }

  return (
    <article className="note" aria-label={`${label} from ${note.author.name}`}>
      <div className="note__head">
        <Badge tone={tone}>{label}</Badge>
        <Avatar name={note.author.name} size="sm" />
        <b>{note.author.name}</b>
        <span className="pc-muted small">{timeAgo(note.createdAt)}</span>
        <span className="pc-spacer" />
        {note.resolved && (
          <>
            <Badge tone="approved">{note.resolved === 'applied' ? 'Applied' : 'Resolved'}</Badge>
            <Button variant="ghost" size="sm" onClick={() => setIsExpanded(false)}>
              Hide
            </Button>
          </>
        )}
        {note.can.resolve && (
          <Button
            size="sm"
            icon="check"
            disabled={change.isPending}
            onClick={() => change.mutate(() => api.resolveNote(note.id))}
          >
            Resolve
          </Button>
        )}
      </div>
      <MarkdownText text={note.text} />
      {note.proposed !== null && (
        <div className="sugg" role="group" aria-label="Suggested change">
          {note.before !== null && (
            <div className="sugg__row sugg__del">
              <span aria-label="Remove">−</span>
              <div>{note.before || <i>Empty</i>}</div>
            </div>
          )}
          <div className="sugg__row sugg__add">
            <span aria-label="Add">+</span>
            <div>{note.proposed || <i>Empty</i>}</div>
          </div>
          {note.can.apply && saveFirst && (
            <div className="sugg__foot">
              <Button
                size="sm"
                icon="check"
                disabled={change.isPending}
                onClick={() =>
                  change.mutate(async () => api.applyNote(note.id, { version: await saveFirst() }), {
                    onSuccess: () => showToast('Suggestion applied.'),
                  })
                }
              >
                Apply suggestion
              </Button>
            </div>
          )}
        </div>
      )}
      <Thread
        task={task}
        replies={note.replies}
        onReply={note.resolved ? undefined : (text) => api.replyToNote(note.id, { text })}
      />
    </article>
  );
}

const proposalLabels: Record<Section['type'], string> = {
  text: 'Suggested text',
  callout: 'Suggested text',
  checklist: 'Suggested items, one per line',
  code: 'Suggested code',
  diagram: 'Suggested diagram lines',
};

export interface NoteFormProps {
  task: TaskDetail;
  section: Section;
  kind: NoteKind;
  onClose: () => void;
}

export function NoteForm({ task, section, kind, onClose }: NoteFormProps) {
  const change = useTaskChange(task.key);
  const [text, setText] = useState('');

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // Forms send line breaks as \r\n. Sections are stored with \n.
    const proposed = kind === 'suggestion' ? String(form.get('proposed')).replaceAll('\r\n', '\n') : null;
    change.mutate(
      () => api.addNote(task.key, { sectionId: section.id, kind, text, proposed }),
      { onSuccess: onClose },
    );
  }

  return (
    <form className="note note--form" onSubmit={onSubmit}>
      <div className="note__head">
        <Badge tone={kinds[kind].tone}>{kinds[kind].label}</Badge>
        <span className="pc-muted small">on “{section.title}”</span>
      </div>
      <MarkdownField
        name="text"
        label={kind === 'question' ? 'What should the author clarify?' : 'Why this change?'}
        isSmall
        autoFocus
        hasBot
        projectId={task.project.id}
        onChange={setText}
      />
      {kind === 'suggestion' && (
        <Field label={proposalLabels[section.type]}>
          <textarea
            className={section.type === 'code' || section.type === 'diagram' ? 'pc-textarea code-in' : 'pc-textarea'}
            name="proposed"
            rows={5}
            defaultValue={sectionText(section)}
          />
        </Field>
      )}
      <div className="pc-row-flex">
        <span className="pc-spacer" />
        <Button variant="ghost" size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!text.trim() || change.isPending}>
          {kind === 'question' ? 'Add question' : 'Add suggestion'}
        </Button>
      </div>
    </form>
  );
}
