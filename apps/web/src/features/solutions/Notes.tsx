import { sectionText, type Note, type NoteKind, type Section, type TaskDetail } from '@cadence/contracts';
import { Avatar, Badge, Button, Field, Icon } from '@cadence/ui';
import { useState, type FormEvent } from 'react';
import { api, useTaskChange } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { RichText } from '../../lib/RichText.tsx';
import { showToast } from '../../lib/toast.ts';

const kinds = {
  question: { label: 'Question', tone: 'review' },
  suggestion: { label: 'Suggestion', tone: 'pending' },
} as const;

export interface NoteCardProps {
  taskKey: string;
  note: Note;
  /** Given while editing, so unsaved text reaches the server before a suggestion is applied to it. */
  saveFirst?: () => Promise<number>;
}

export function NoteCard({ taskKey, note, saveFirst }: NoteCardProps) {
  const change = useTaskChange(taskKey);
  const [isExpanded, setIsExpanded] = useState(false);
  const [reply, setReply] = useState('');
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

  function onReply(event: FormEvent) {
    event.preventDefault();
    change.mutate(() => api.replyToNote(note.id, { text: reply }), { onSuccess: () => setReply('') });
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
      <RichText text={note.text} />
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
      {note.replies.map((entry) => (
        <div key={entry.id} className="note__reply">
          <Avatar name={entry.author.name} size="sm" />
          <div>
            <b>{entry.author.name}</b> <span className="pc-muted small">{timeAgo(entry.createdAt)}</span>
            <RichText text={entry.text} />
          </div>
        </div>
      ))}
      {!note.resolved && (
        <form className="note__replyform" onSubmit={onReply}>
          <input
            className="pc-input"
            aria-label="Reply"
            placeholder="Reply…"
            value={reply}
            onChange={(event) => setReply(event.target.value)}
          />
          <Button type="submit" size="sm" disabled={!reply.trim() || change.isPending}>
            Reply
          </Button>
        </form>
      )}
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

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // Forms send line breaks as \r\n. Sections are stored with \n.
    const proposed = kind === 'suggestion' ? String(form.get('proposed')).replaceAll('\r\n', '\n') : null;
    change.mutate(
      () => api.addNote(task.key, { sectionId: section.id, kind, text: String(form.get('text')), proposed }),
      { onSuccess: onClose },
    );
  }

  return (
    <form className="note note--form" onSubmit={onSubmit}>
      <div className="note__head">
        <Badge tone={kinds[kind].tone}>{kinds[kind].label}</Badge>
        <span className="pc-muted small">on “{section.title}”</span>
      </div>
      <Field label={kind === 'question' ? 'What should the author clarify?' : 'Why this change?'}>
        <textarea className="pc-textarea" name="text" required autoFocus />
      </Field>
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
        <Button type="submit" size="sm" disabled={change.isPending}>
          {kind === 'question' ? 'Add question' : 'Add suggestion'}
        </Button>
      </div>
    </form>
  );
}
