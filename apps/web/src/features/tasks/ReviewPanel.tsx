import type { TaskDetail } from '@cadence/contracts';
import { Avatar, Badge, EmptyState } from '@cadence/ui';
import { timeAgo } from '../../lib/format.ts';
import { api } from '../../lib/api.ts';
import { MarkdownText } from '../../lib/markdown/index.tsx';
import { ResolveRequest } from '../discussion/ResolveRequest.tsx';
import { Thread } from '../discussion/Thread.tsx';
import { NoteCard } from '../solutions/Notes.tsx';
import { reviewItems, type ReviewItem } from './review-items.ts';

export interface ReviewPanelProps {
  task: TaskDetail;
  saveFirst?: () => Promise<number>;
  onShowSection: (sectionId: string) => void;
}

/** Everything raised about the solution, to keep in view while reading or changing it. */
export function ReviewPanel({ task, saveFirst, onShowSection }: ReviewPanelProps) {
  const { open, closed } = reviewItems(task);

  const show = (item: ReviewItem) => {
    if ('request' in item) {
      const { request } = item;
      return (
        <article key={request.id} className="note" aria-label={`Change request from ${request.author.name}`}>
          <div className="note__head">
            <b>Change request</b>
            <Avatar name={request.author.name} size="sm" />
            <span>{request.author.name}</span>
            <span className="pc-muted small">{timeAgo(request.createdAt)}</span>
            <span className="pc-spacer" />
            <ResolveRequest taskKey={task.key} request={request} />
          </div>
          <MarkdownText text={request.text} />
          <Thread
            task={task}
            replies={request.replies}
            onReply={(text) => api.replyToComment(request.id, { text })}
          />
        </article>
      );
    }
    const { note } = item;
    const title = note.sectionTitle || 'Untitled section';
    return (
      <div key={note.id} className="review-panel__item">
        {task.sections.some((section) => section.id === note.sectionId) ? (
          <button type="button" className="review-panel__where" onClick={() => onShowSection(note.sectionId)}>
            {title}
          </button>
        ) : (
          <span className="hint">{title} (removed)</span>
        )}
        <NoteCard task={task} note={note} saveFirst={saveFirst} />
      </div>
    );
  };

  return (
    <aside className="review-panel" aria-label="Review">
      <div className="review-panel__head">
        <h2 className="body-strong">Review</h2>
        <span className="pc-spacer" />
        <span className="small pc-muted">{open.length ? `${open.length} open` : 'Nothing open'}</span>
      </div>
      <div className="review-panel__body">
        {!open.length && !closed.length && (
          <EmptyState title="Nothing to answer">
            Questions, suggestions and change requests from the review appear here.
          </EmptyState>
        )}
        {open.map(show)}
        {closed.length > 0 && <h3 className="review-panel__label">Earlier</h3>}
        {closed.map(show)}
      </div>
    </aside>
  );
}
