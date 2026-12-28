import {
  describeActivity,
  type Activity,
  type ActivityKind,
  type Comment,
  type TaskDetail,
} from '@cadence/contracts';
import { Avatar, Button, Icon, Segmented, type IconName, type Tone } from '@cadence/ui';
import { useState, type FormEvent } from 'react';
import { api, useTaskChange } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { MarkdownField, MarkdownText } from '../../lib/markdown/index.tsx';
import { useMe } from '../auth/useMe.ts';
import { ResolveRequest } from '../discussion/ResolveRequest.tsx';
import { Thread } from '../discussion/Thread.tsx';

export const activityLooks: Record<ActivityKind, [IconName, Tone]> = {
  created: ['plus', 'neutral'],
  assigned: ['people', 'neutral'],
  reviewer_changed: ['people', 'neutral'],
  details_changed: ['tag', 'neutral'],
  solution_started: ['edit', 'neutral'],
  submitted: ['send', 'review'],
  withdrawn: ['edit', 'neutral'],
  changes_requested: ['close', 'rejected'],
  approved: ['check', 'approved'],
  approval_revoked: ['close', 'rejected'],
  started: ['branch', 'review'],
  done: ['check', 'approved'],
  question_asked: ['question', 'review'],
  change_suggested: ['suggest', 'pending'],
  note_resolved: ['check', 'approved'],
  suggestion_applied: ['check', 'approved'],
  request_resolved: ['check', 'approved'],
};

type Show = 'all' | 'comments' | 'changes';

/** Comments and events in one list. Without the log, only the comments. */
export function Timeline({ task, hasLog }: { task: TaskDetail; hasLog: boolean }) {
  const [chosen, setShow] = useState<Show>('all');
  const show = hasLog ? chosen : 'comments';
  const entries = [
    ...(show === 'changes' ? [] : task.comments.map((comment) => ({ at: comment.createdAt, comment }))),
    ...(show === 'comments' ? [] : task.activity.map((activity) => ({ at: activity.createdAt, activity }))),
  ].toSorted((a, b) => a.at.localeCompare(b.at));

  const option = (value: Show, label: string, count: number) => ({
    value,
    label: (
      <>
        {label} <span className="pc-muted">{count}</span>
      </>
    ),
  });

  return (
    <>
      <div className="tl-filter">
        <h2 className="body-strong">{hasLog ? 'Activity' : 'Comments'}</h2>
        <span className="pc-spacer" />
        {hasLog && (
          <Segmented
            label="Show"
            value={show}
            onChange={setShow}
            options={[
              option('all', 'Everything', task.comments.length + task.activity.length),
              option('comments', 'Comments', task.comments.length),
              option('changes', 'Change log', task.activity.length),
            ]}
          />
        )}
      </div>
      {entries.map((entry) =>
        'comment' in entry ? (
          <CommentCard key={entry.comment.id} task={task} comment={entry.comment} />
        ) : (
          <ActivityLine key={entry.activity.id} activity={entry.activity} />
        ),
      )}
      {!entries.length && <p className="tl-pin pc-muted">Nothing here yet.</p>}
    </>
  );
}

function roleIn(task: TaskDetail, userId: string): string | null {
  if (userId === task.assignee.id) return 'Assignee';
  if (userId === task.reviewer.id) return 'Reviewer';
  if (userId === task.creator.id) return 'Creator';
  return null;
}

function CommentCard({ task, comment }: { task: TaskDetail; comment: Comment }) {
  const role = roleIn(task, comment.author.id);
  return (
    <article className="tl-item tl-comment">
      <Avatar name={comment.author.name} />
      <div className="gh-card">
        <div className="gh-card__head">
          <b>{comment.author.name}</b>
          <span className="pc-muted">
            {comment.kind === 'change_request' ? 'requested changes' : 'commented'} {timeAgo(comment.createdAt)}
          </span>
          <span className="pc-spacer" />
          {role && <span className="gh-role">{role}</span>}
          {comment.kind === 'change_request' && <ResolveRequest taskKey={task.key} request={comment} />}
        </div>
        <div className="gh-card__body thread">
          <MarkdownText text={comment.text} />
          <Thread
            task={task}
            replies={comment.replies}
            onReply={(text) => api.replyToComment(comment.id, { text })}
          />
        </div>
      </div>
    </article>
  );
}

function ActivityLine({ activity }: { activity: Activity }) {
  const [icon, tone] = activityLooks[activity.kind];
  return (
    <div className="tl-item tl-event">
      <span className={tone === 'neutral' ? 'tl-ico' : `tl-ico tl-ico--${tone}`}>
        <Icon name={icon} />
      </span>
      <div className="tl-text">
        <b>{activity.actor.name}</b> {describeActivity(activity)} · {timeAgo(activity.createdAt)}
      </div>
    </div>
  );
}

export function CommentBox({ task }: { task: TaskDetail }) {
  const me = useMe();
  const change = useTaskChange(task.key);
  const [text, setText] = useState('');
  /** A new key gives an empty editor. */
  const [sent, setSent] = useState(0);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    change.mutate(() => api.addComment(task.key, { text }), {
      onSuccess: () => {
        setText('');
        setSent(sent + 1);
      },
    });
  }

  return (
    <div className="tl-item tl-comment">
      <Avatar name={me.name} />
      <form className="gh-card" onSubmit={onSubmit}>
        <div className="gh-card__body">
          <MarkdownField
            key={sent}
            name="text"
            label="Comment"
            isLabelHidden
            isSmall
            hasBot
            placeholder="Leave a comment. Type @ for people, # for tasks."
            projectId={task.project.id}
            onChange={setText}
          />
        </div>
        <div className="gh-card__foot">
          <span className="small pc-muted">Commenting as {me.name}</span>
          <span className="pc-spacer" />
          <Button type="submit" disabled={!text.trim() || change.isPending}>
            Comment
          </Button>
        </div>
      </form>
    </div>
  );
}
