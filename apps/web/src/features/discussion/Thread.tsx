import type { Reply, TaskDetail } from '@cadence/contracts';
import { Avatar, Button } from '@cadence/ui';
import { useState, type FormEvent } from 'react';
import { useTaskChange } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { MarkdownField, MarkdownText } from '../../lib/markdown/index.tsx';

export interface ThreadProps {
  task: TaskDetail;
  replies: Reply[];
  /** Left out when nobody can answer any more. */
  onReply?: (text: string) => Promise<TaskDetail>;
}

/** The answers to a comment, a change request or a note, and a place to add one. */
export function Thread({ task, replies, onReply }: ThreadProps) {
  return (
    <>
      {replies.map((reply) => (
        <div key={reply.id} className="note__reply">
          <Avatar name={reply.author.name} size="sm" />
          <div className="note__replytext">
            <b>{reply.author.name}</b> <span className="pc-muted small">{timeAgo(reply.createdAt)}</span>
            <MarkdownText text={reply.text} />
          </div>
        </div>
      ))}
      {onReply && task.can.comment && <ReplyForm task={task} onReply={onReply} />}
    </>
  );
}

/** A page can have many threads, so the editor only opens when someone wants to answer. */
function ReplyForm({ task, onReply }: { task: TaskDetail; onReply: (text: string) => Promise<TaskDetail> }) {
  const change = useTaskChange(task.key);
  const [isOpen, setIsOpen] = useState(false);
  const [text, setText] = useState('');

  function close() {
    setIsOpen(false);
    setText('');
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    change.mutate(() => onReply(text), { onSuccess: close });
  }

  if (!isOpen) {
    return (
      <button type="button" className="reply-open" onClick={() => setIsOpen(true)}>
        Reply…
      </button>
    );
  }
  return (
    <form className="stack-sm" onSubmit={onSubmit}>
      <MarkdownField
        name="text"
        label="Reply"
        isLabelHidden
        isSmall
        autoFocus
        hasBot
        projectId={task.project.id}
        onChange={setText}
      />
      <div className="pc-row-flex">
        <span className="pc-spacer" />
        <Button variant="ghost" size="sm" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" size="sm" disabled={!text.trim() || change.isPending}>
          Reply
        </Button>
      </div>
    </form>
  );
}
