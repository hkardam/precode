import {
  trackerProviderLabels,
  trackerProviderSchema,
  type AddTrackerInput,
  type ImportIssuesInput,
  type ImportResult,
  type Project,
  type Tracker,
} from '@cadence/contracts';
import { Badge, Button, Dialog, EmptyState, Field } from '@cadence/ui';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type FormEvent } from 'react';
import { api, messageOf, queries } from '../../lib/api.ts';
import { plural, timeAgo } from '../../lib/format.ts';
import { Loaded } from '../../lib/LoadState.tsx';
import { showToast } from '../../lib/toast.ts';
import type { IntegrationCardProps } from '../projects/ProjectIntegrations.tsx';
import { useIntegrationChange } from './useIntegrationChange.ts';

export function TrackersCard({ project, integrations: { trackers } }: IntegrationCardProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [importing, setImporting] = useState<Tracker | null>(null);
  const change = useIntegrationChange(project.id);
  return (
    <section className="pc-card" aria-labelledby="trackers-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="trackers-title">
          Issue trackers
        </h2>
        <span className="pc-spacer" />
        <Button size="sm" icon="plus" onClick={() => setIsAdding(true)}>
          Connect repository
        </Button>
      </div>
      {trackers.length ? (
        <ul className="pc-list">
          {trackers.map((tracker) => (
            <li key={tracker.id} className="pc-list__row person">
              <div className="pc-list__main">
                <div className="body-strong person__email">{tracker.path}</div>
                <div className="pc-list__meta">
                  <span>{tracker.importedAt ? `last import ${timeAgo(tracker.importedAt)}` : 'nothing imported yet'}</span>
                  {!tracker.hasToken && <span>no access token</span>}
                </div>
              </div>
              <Badge>{trackerProviderLabels[tracker.provider]}</Badge>
              <Button size="sm" aria-label={`Import issues from ${tracker.path}`} onClick={() => setImporting(tracker)}>
                Import issues
              </Button>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Disconnect ${tracker.path}`}
                disabled={change.isPending}
                onClick={() => change.mutate(() => api.removeTracker(project.id, tracker.id))}
              >
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No issue trackers yet">Bring in open issues from GitHub or GitLab.</EmptyState>
      )}
      {isAdding && <AddTrackerDialog projectId={project.id} onClose={() => setIsAdding(false)} />}
      {importing && <ImportDialog project={project} tracker={importing} onClose={() => setImporting(null)} />}
    </section>
  );
}

const tokenHints = {
  github: 'Only for private repositories. A fine-grained token that can read issues is enough.',
  gitlab: 'Only for private projects. A token with the read_api scope is enough.',
};

function AddTrackerDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const add = useIntegrationChange(projectId, { toastErrors: false });
  const [provider, setProvider] = useState<AddTrackerInput['provider']>('github');

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: AddTrackerInput = {
      provider,
      path: String(form.get('path')),
      token: String(form.get('token')) || undefined,
    };
    add.mutate(async () => {
      const result = await api.addTracker(projectId, input);
      showToast(`Connected ${input.path}. Import its issues when you are ready.`);
      onClose();
      return result;
    });
  }

  return (
    <Dialog
      title="Connect a repository"
      onClose={onClose}
      actions={
        <>
          {add.isError && (
            <p className="form-error" role="alert">
              {messageOf(add.error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="add-tracker" variant="primary" disabled={add.isPending}>
            {add.isPending ? 'Checking…' : 'Connect'}
          </Button>
        </>
      }
    >
      <form id="add-tracker" className="stack-sm" onSubmit={onSubmit}>
        <div className="field-row">
          <Field label="Service">
            <select
              className="pc-select pc-select--md"
              value={provider}
              onChange={(event) => setProvider(trackerProviderSchema.parse(event.target.value))}
            >
              {trackerProviderSchema.options.map((option) => (
                <option key={option} value={option}>
                  {trackerProviderLabels[option]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Repository">
            <input
              className="pc-input"
              name="path"
              required
              maxLength={200}
              pattern="[\w.\-]+(/[\w.\-]+)+"
              title="Write it as owner/name"
              placeholder="owner/name"
              autoFocus
            />
          </Field>
        </div>
        <Field label="Access token" hint={tokenHints[provider]}>
          <input className="pc-input" name="token" type="password" maxLength={500} autoComplete="off" />
        </Field>
      </form>
    </Dialog>
  );
}

function describeImport({ imported, known, isPartial }: ImportResult): string {
  const parts = [
    imported ? `Imported ${plural(imported, 'issue')}.` : 'There were no new issues.',
    known && `${known} ${known === 1 ? 'was' : 'were'} already here.`,
    isPartial && 'There are more open issues than one import reads, so the newest are missing.',
  ];
  return parts.filter(Boolean).join(' ');
}

function ImportDialog({ project, tracker, onClose }: { project: Project; tracker: Tracker; onClose: () => void }) {
  const client = useQueryClient();
  const members = useQuery(queries.members(project.id));
  const [assigneeId, setAssigneeId] = useState('');
  const [reviewerId, setReviewerId] = useState('');
  const run = useMutation({
    mutationFn: async (input: ImportIssuesInput) => {
      showToast(describeImport(await api.importIssues(project.id, tracker.id, input)));
      onClose();
      await client.invalidateQueries({ predicate: (query) => query.queryKey[0] !== 'me' });
    },
  });

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    run.mutate({ assigneeId, reviewerId });
  }

  return (
    <Dialog
      title={`Import from ${tracker.path}`}
      onClose={onClose}
      actions={
        <>
          {run.isError && (
            <p className="form-error" role="alert">
              {messageOf(run.error)}
            </p>
          )}
          <span className="pc-spacer" />
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="import-issues" variant="primary" disabled={run.isPending}>
            {run.isPending ? 'Importing…' : 'Import open issues'}
          </Button>
        </>
      }
    >
      <form id="import-issues" className="stack-sm" onSubmit={onSubmit}>
        <p>
          Every open issue that is not here yet becomes a task. You can reassign them later. Nothing changes in{' '}
          {trackerProviderLabels[tracker.provider]}.
        </p>
        <Loaded query={members}>
          {(list) => (
            <>
              <div className="field-row">
                <Field label="Assignee">
                  <select
                    className="pc-select pc-select--md"
                    required
                    value={assigneeId}
                    onChange={(event) => setAssigneeId(event.target.value)}
                  >
                    <option value="">Choose who gets them</option>
                    {list
                      .filter((member) => member.can.write && member.id !== reviewerId)
                      .map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}
                        </option>
                      ))}
                  </select>
                </Field>
                <Field label="Reviewer">
                  <select
                    className="pc-select pc-select--md"
                    required
                    value={reviewerId}
                    onChange={(event) => setReviewerId(event.target.value)}
                  >
                    <option value="">Choose who approves</option>
                    {list
                      .filter((member) => member.can.review && member.id !== assigneeId)
                      .map((member) => (
                        <option key={member.id} value={member.id}>
                          {member.name}
                        </option>
                      ))}
                  </select>
                </Field>
              </div>
              {list.filter((member) => member.can.write).length < 2 && (
                <p className="notice">A task needs two people. Add someone to {project.name} first, on its Overview tab.</p>
              )}
            </>
          )}
        </Loaded>
      </form>
    </Dialog>
  );
}
