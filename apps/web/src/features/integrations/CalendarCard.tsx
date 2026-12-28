import { Badge, Button } from '@cadence/ui';
import { useMutation } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api, messageOf } from '../../lib/api.ts';
import { timeAgo } from '../../lib/format.ts';
import { showToast } from '../../lib/toast.ts';
import type { IntegrationCardProps } from '../projects/ProjectIntegrations.tsx';
import { useIntegrationChange } from './useIntegrationChange.ts';

/** What the server adds to the address when Google sends someone back. */
const outcomes: Record<string, string> = {
  denied: 'Google Calendar was not connected, because access to calendars was not given.',
  failed: 'Google Calendar could not be connected. Try again in a moment.',
};

export function CalendarCard({ project, integrations }: IntegrationCardProps) {
  const { isAvailable, connection } = integrations.calendar;
  const [params] = useSearchParams();
  const outcome = params.get('calendar') ?? '';
  const change = useIntegrationChange(project.id);
  const connect = useMutation({
    mutationFn: () => api.connectCalendar(project.id),
    onSuccess: ({ url }) => window.location.assign(url),
    onError: (error) => showToast(messageOf(error), 'error'),
  });
  const connectButton = (label: string) => (
    <Button variant="primary" disabled={connect.isPending || connect.isSuccess} onClick={() => connect.mutate()}>
      {label}
    </Button>
  );

  return (
    <section className="pc-card" aria-labelledby="calendar-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="calendar-title">
          Google Calendar
        </h2>
        <span className="pc-spacer" />
        {connection && (
          <Badge tone={connection.problem ? 'rejected' : 'approved'}>
            {connection.problem ? 'Stopped' : 'Connected'}
          </Badge>
        )}
      </div>
      <div className="pc-card__body stack-sm">
        {connection ? (
          <>
            {connection.problem && (
              <p className="notice" role="alert">
                {connection.problem}
              </p>
            )}
            <p>
              Due dates appear in the calendar “{project.name} · Cadence”. Share it with your team from{' '}
              <a href="https://calendar.google.com/" target="_blank" rel="noreferrer">
                Google Calendar
              </a>
              .
            </p>
            <p className="small pc-muted">
              Connected by {connection.connectedBy.name}
              {connection.syncedAt && ` · last changed ${timeAgo(connection.syncedAt)}`}
            </p>
            <div className="pc-row-flex">
              {connection.problem && isAvailable && connectButton('Connect again')}
              <Button
                disabled={change.isPending}
                onClick={() =>
                  change.mutate(async () => {
                    const result = await api.disconnectCalendar(project.id);
                    showToast('Disconnected. The calendar stays in Google, but no longer changes.');
                    return result;
                  })
                }
              >
                Disconnect
              </Button>
            </div>
          </>
        ) : (
          <>
            {outcomes[outcome] && (
              <p className="notice" role="alert">
                {outcomes[outcome]}
              </p>
            )}
            <p>
              Puts the due dates of this project in a calendar your team can share. Cadence only sees the calendar it
              makes, never anyone’s own events.
            </p>
            {isAvailable ? (
              <div>{connectButton('Connect Google Calendar')}</div>
            ) : (
              <p className="notice">
                Not set up on this server yet. Whoever runs it has to add Google credentials, as the README explains.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
