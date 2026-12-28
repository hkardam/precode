import { channelKindLabels, type AddChannelInput } from '@cadence/contracts';
import { Badge, Button, Dialog, EmptyState, Field } from '@cadence/ui';
import { useState, type FormEvent } from 'react';
import { api, messageOf } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';
import type { IntegrationCardProps } from '../projects/ProjectIntegrations.tsx';
import { useIntegrationChange } from './useIntegrationChange.ts';

export function ChannelsCard({ project, integrations }: IntegrationCardProps) {
  const { channels, slackApp } = integrations;
  const [isAdding, setIsAdding] = useState(false);
  const change = useIntegrationChange(project.id);
  return (
    <section className="pc-card" aria-labelledby="channels-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="channels-title">
          Team channels
        </h2>
        <span className="pc-spacer" />
        <Button size="sm" icon="plus" onClick={() => setIsAdding(true)}>
          Add channel
        </Button>
      </div>
      {channels.length || slackApp.hasChannel ? (
        <ul className="pc-list">
          {slackApp.hasChannel && (
            <li className="pc-list__row person">
              <div className="pc-list__main">
                <div className="body-strong">Channel linked from Slack</div>
                <div className="pc-list__meta">
                  <span>Uses the Cadence app, which also answers there</span>
                </div>
              </div>
              <Badge>Slack</Badge>
              <Button
                variant="ghost"
                size="sm"
                aria-label="Disconnect the channel linked from Slack"
                disabled={change.isPending}
                onClick={() => change.mutate(() => api.unlinkSlackApp(project.id))}
              >
                Disconnect
              </Button>
            </li>
          )}
          {channels.map((channel) => (
            <li key={channel.id} className="pc-list__row person">
              <div className="pc-list__main body-strong">{channel.name}</div>
              <Badge>{channelKindLabels[channel.kind]}</Badge>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Disconnect ${channel.name}`}
                disabled={change.isPending}
                onClick={() => change.mutate(() => api.removeChannel(project.id, channel.id))}
              >
                Disconnect
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No channels yet">
          Approved solutions and daily reminders can go to Slack, Google Chat or Discord.
        </EmptyState>
      )}
      {isAdding && <AddChannelDialog projectId={project.id} onClose={() => setIsAdding(false)} />}
    </section>
  );
}

function AddChannelDialog({ projectId, onClose }: { projectId: string; onClose: () => void }) {
  const add = useIntegrationChange(projectId, { toastErrors: false });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: AddChannelInput = { name: String(form.get('name')), webhookUrl: String(form.get('webhookUrl')) };
    add.mutate(async () => {
      const result = await api.addChannel(projectId, input);
      showToast(`Connected ${input.name}. A test message is waiting there.`);
      onClose();
      return result;
    });
  }

  return (
    <Dialog
      title="Add a team channel"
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
          <Button type="submit" form="add-channel" variant="primary" disabled={add.isPending}>
            {add.isPending ? 'Testing…' : 'Send test and add'}
          </Button>
        </>
      }
    >
      <form id="add-channel" className="stack-sm" onSubmit={onSubmit}>
        <Field label="Name">
          <input className="pc-input" name="name" required maxLength={80} placeholder="#delivery" autoFocus />
        </Field>
        <Field label="Webhook address" hint="Anyone with this address can post in the channel, so it is stored encrypted.">
          <input className="pc-input" name="webhookUrl" type="url" required maxLength={2000} autoComplete="off" />
        </Field>
        <dl className="roles small">
          <dt>Slack</dt>
          <dd>
            Create an app at{' '}
            <a href="https://api.slack.com/apps" target="_blank" rel="noreferrer">
              api.slack.com/apps
            </a>
            , then turn on Incoming Webhooks and add one for the channel
          </dd>
          <dt>Google Chat</dt>
          <dd>In the space, open Apps &amp; integrations, then Webhooks. Needs Google Workspace</dd>
          <dt>Discord</dt>
          <dd>In the channel’s settings, open Integrations, then Webhooks</dd>
        </dl>
      </form>
    </Dialog>
  );
}
