import { describeActivity, openChangeRequests, type TaskDetail } from '@cadence/contracts';
import { Button, Dialog, Icon, type IconName, type Tone } from '@cadence/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api, useTaskChange } from '../../lib/api.ts';
import { dueLabel, plural, timeAgo } from '../../lib/format.ts';
import { MarkdownField } from '../../lib/markdown/index.tsx';
import { showToast } from '../../lib/toast.ts';

interface ReviewBoxProps {
  task: TaskDetail;
  /** Saves what is being written, because starting work closes the editor. */
  saveFirst: () => Promise<unknown>;
  isPinned?: boolean;
}

/** Says where the task stands and offers the one or two things this person can do about it. */
export function ReviewBox({ task, saveFirst, isPinned = false }: ReviewBoxProps) {
  const change = useTaskChange(task.key);
  const [isRequesting, setIsRequesting] = useState(false);
  const { can, assignee, reviewer } = task;
  const open = task.notes.filter((note) => !note.resolved).length + openChangeRequests(task).length;
  const notes = open ? ` · ${plural(open, 'open review item')}` : '';

  const act = (run: () => Promise<TaskDetail>, done: string) =>
    change.mutate(run, { onSuccess: () => showToast(done) });

  const start = can.start && (
    <Button
      variant="primary"
      icon="branch"
      disabled={change.isPending}
      onClick={() =>
        act(async () => {
          await saveFirst();
          return api.start(task.key);
        }, 'Started. The branch name is in the sidebar.')
      }
    >
      Start work
    </Button>
  );
  const approvedBy = task.approvedBy && `approved by ${task.approvedBy.name}`;
  /** What the assignee is asked for depends on what the rhythm needs before work may start. */
  const firstStep = {
    free: 'Start work, or write a solution first',
    plan: 'Write and submit the solution, then start work',
    review: 'Write the solution, then submit it for review',
  }[task.rhythm ?? 'review'];

  function content(): { tone: Tone; icon: IconName; title: string; detail: string; actions?: ReactNode } {
    switch (task.status) {
      case 'open':
      case 'draft':
        return {
          tone: 'pending',
          icon: 'edit',
          title: can.editSolution
            ? firstStep
            : `Waiting for ${assignee.name} to ${task.status === 'open' ? 'write' : 'finish'} the solution`,
          detail: `Reviewer: ${reviewer.name} · ${dueLabel(task.dueOn)}`,
          actions: start,
        };
      case 'submitted': {
        const submitted = task.submittedAt ? `Submitted ${timeAgo(task.submittedAt)}` : 'Submitted';
        return {
          tone: 'review',
          icon: 'send',
          title:
            task.rhythm === 'free' || task.rhythm === 'plan'
              ? `Submitted. ${assignee.name} can start without waiting for the review`
              : can.review
                ? `${assignee.name} is waiting for your review`
                : `Waiting for ${reviewer.name} to review`,
          detail: `${submitted} · ${plural(task.sections.length, 'section')}${notes}`,
          actions: can.review ? (
            <>
              <Button variant="danger" onClick={() => setIsRequesting(true)}>
                Request changes
              </Button>
              <Button
                variant="primary"
                disabled={change.isPending}
                onClick={() =>
                  act(() => api.approve(task.key, { version: task.version }), `Approved. ${task.key} is ready for agents.`)
                }
              >
                Approve
              </Button>
            </>
          ) : (
            <>
              {can.withdraw && (
                <Button
                  disabled={change.isPending}
                  onClick={() => act(() => api.withdraw(task.key), 'Back in draft. Submit it again when you’re done.')}
                >
                  Withdraw to edit
                </Button>
              )}
              {start}
            </>
          ),
        };
      }
      case 'changes':
        return {
          tone: 'rejected',
          icon: 'close',
          title: 'Changes requested',
          detail: can.editSolution
            ? `Update the solution, then submit it again${notes}`
            : `Waiting for ${assignee.name} to update the solution${notes}`,
          actions: start,
        };
      case 'approved':
        return {
          tone: 'approved',
          icon: 'check',
          title: task.approvedBy ? `Approved by ${task.approvedBy.name}` : 'Ready, without an approval',
          detail: !task.approvedBy && !can.start && task.rhythm !== 'free' && task.rhythm !== 'plan'
            ? 'Work can’t start before the solution is approved. Move it back to review.'
            : `${task.approvedAt ? `${timeAgo(task.approvedAt)} · ` : ''}ready for ${assignee.name} or a coding agent to build`,
          actions: (
            <>
              {can.revoke && (
                <Button
                  variant="ghost"
                  disabled={change.isPending}
                  onClick={() => act(() => api.revoke(task.key), 'Approval revoked. The solution is back in review.')}
                >
                  Revoke
                </Button>
              )}
              {start}
            </>
          ),
        };
      case 'in_progress':
        return {
          tone: 'review',
          icon: 'branch',
          title: 'Being built',
          detail: `On ${task.branch ?? 'a branch'} · ${approvedBy ?? 'started without an approval'}`,
          actions: can.finish && (
            <Button
              variant="primary"
              icon="check"
              disabled={change.isPending}
              onClick={() => act(() => api.finish(task.key), `${task.key} is done.`)}
            >
              Mark done
            </Button>
          ),
        };
      case 'done':
        return {
          tone: 'approved',
          icon: 'check',
          title: 'Done',
          detail: `Built by ${assignee.name}${approvedBy ? ` · ${approvedBy}` : ''}`,
        };
    }
  }

  const { tone, icon, title, detail, actions } = content();
  const latest = isPinned ? task.activity.at(-1) : undefined;
  return (
    <section className={isPinned ? 'review-box review-box--pinned' : 'review-box'} aria-label="Status">
      <span className={`tl-ico tl-ico--${tone}`}>
        <Icon name={icon} />
      </span>
      <div className="review-box__text">
        <div className="body-strong">{title}</div>
        <div className="small pc-muted">{detail}</div>
        {latest && (
          <div className="small pc-muted review-box__latest">
            Latest: <b>{latest.actor.name}</b> {describeActivity(latest)} · {timeAgo(latest.createdAt)}
          </div>
        )}
      </div>
      {actions && <div className="pc-row-flex">{actions}</div>}
      {isRequesting && <RequestChangesDialog task={task} onClose={() => setIsRequesting(false)} />}
    </section>
  );
}

function RequestChangesDialog({ task, onClose }: { task: TaskDetail; onClose: () => void }) {
  const change = useTaskChange(task.key);
  const [text, setText] = useState('');

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    change.mutate(() => api.requestChanges(task.key, { version: task.version, text }), {
      onSuccess: () => {
        showToast(`Changes requested. ${task.assignee.name} can edit the solution again.`);
        onClose();
      },
    });
  }

  return (
    <Dialog
      title="Request changes"
      onClose={onClose}
      actions={
        <>
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="request-changes" variant="primary" disabled={!text.trim() || change.isPending}>
            Request changes
          </Button>
        </>
      }
    >
      <form id="request-changes" onSubmit={onSubmit}>
        <MarkdownField
          name="text"
          label="What should change?"
          placeholder="Say which section, and what a good answer looks like."
          autoFocus
          hasBot
          projectId={task.project.id}
          onChange={setText}
        />
        <p className="hint">It stays open on the task until you or {task.assignee.name} resolve it.</p>
      </form>
    </Dialog>
  );
}
