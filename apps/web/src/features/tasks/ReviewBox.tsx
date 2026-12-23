import type { TaskDetail } from '@precode/contracts';
import { Button, Dialog, Field, Icon, type IconName, type Tone } from '@precode/ui';
import { useState, type FormEvent, type ReactNode } from 'react';
import { api, useTaskChange } from '../../lib/api.ts';
import { dueLabel, plural, timeAgo } from '../../lib/format.ts';
import { showToast } from '../../lib/toast.ts';

/** Says where the task stands and offers the one or two things this person can do about it. */
export function ReviewBox({ task }: { task: TaskDetail }) {
  const change = useTaskChange(task.key);
  const [isRequesting, setIsRequesting] = useState(false);
  const { can, assignee, reviewer } = task;
  const openNotes = task.notes.filter((note) => !note.resolved).length;
  const notes = openNotes ? ` · ${plural(openNotes, 'open review note')}` : '';

  const act = (run: () => Promise<TaskDetail>, done: string) =>
    change.mutate(run, { onSuccess: () => showToast(done) });

  function content(): { tone: Tone; icon: IconName; title: string; detail: string; actions?: ReactNode } {
    switch (task.status) {
      case 'open':
      case 'draft':
        return {
          tone: 'pending',
          icon: 'edit',
          title: can.editSolution
            ? 'Write the solution, then submit it for review'
            : `Waiting for ${assignee.name} to ${task.status === 'open' ? 'write' : 'finish'} the solution`,
          detail: `Reviewer: ${reviewer.name} · ${dueLabel(task.dueOn)}`,
        };
      case 'submitted': {
        const submitted = task.submittedAt ? `Submitted ${timeAgo(task.submittedAt)}` : 'Submitted';
        return {
          tone: 'review',
          icon: 'send',
          title: can.review ? `${assignee.name} is waiting for your review` : `Waiting for ${reviewer.name} to review`,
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
            can.withdraw && (
              <Button
                disabled={change.isPending}
                onClick={() => act(() => api.withdraw(task.key), 'Back in draft. Submit it again when you’re done.')}
              >
                Withdraw to edit
              </Button>
            )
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
        };
      case 'approved':
        return {
          tone: 'approved',
          icon: 'check',
          title: `Approved by ${task.approvedBy?.name ?? reviewer.name}`,
          detail: `${task.approvedAt ? `${timeAgo(task.approvedAt)} · ` : ''}ready for ${assignee.name} or a coding agent to build`,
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
              {can.start && (
                <Button
                  variant="primary"
                  icon="branch"
                  disabled={change.isPending}
                  onClick={() => act(() => api.start(task.key), 'Started. The branch name is in the sidebar.')}
                >
                  Start work
                </Button>
              )}
            </>
          ),
        };
      case 'in_progress':
        return {
          tone: 'review',
          icon: 'branch',
          title: 'Being built',
          detail: `On ${task.branch ?? 'a branch'} · approved by ${task.approvedBy?.name ?? reviewer.name}`,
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
          detail: `Approved by ${task.approvedBy?.name ?? reviewer.name} and built by ${assignee.name}`,
        };
    }
  }

  const { tone, icon, title, detail, actions } = content();
  return (
    <section className="review-box" aria-label="Status">
      <span className={`tl-ico tl-ico--${tone}`}>
        <Icon name={icon} />
      </span>
      <div className="review-box__text">
        <div className="body-strong">{title}</div>
        <div className="small pc-muted">{detail}</div>
      </div>
      {actions && <div className="pc-row-flex">{actions}</div>}
      {isRequesting && <RequestChangesDialog task={task} onClose={() => setIsRequesting(false)} />}
    </section>
  );
}

function RequestChangesDialog({ task, onClose }: { task: TaskDetail; onClose: () => void }) {
  const change = useTaskChange(task.key);

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = String(new FormData(event.currentTarget).get('text'));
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
          <Button type="submit" form="request-changes" variant="primary" disabled={change.isPending}>
            Request changes
          </Button>
        </>
      }
    >
      <form id="request-changes" onSubmit={onSubmit}>
        <Field label="What should change?" hint="This is posted as a comment on the task.">
          <textarea
            className="pc-textarea"
            name="text"
            required
            autoFocus
            placeholder="Say which section, and what a good answer looks like."
          />
        </Field>
      </form>
    </Dialog>
  );
}
