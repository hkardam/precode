import { botModeSchema, type BotMode } from '@cadence/contracts';
import { Button, Field } from '@cadence/ui';
import { useState, type FormEvent } from 'react';
import { api } from '../../lib/api.ts';
import { showToast } from '../../lib/toast.ts';
import type { IntegrationCardProps } from '../projects/ProjectIntegrations.tsx';
import { useIntegrationChange } from './useIntegrationChange.ts';

const modes: Record<BotMode, [string, string]> = {
  auto_remind: [
    'Auto-remind',
    'Sends updates, and a list of late work and waiting reviews every working day. Also answers in Slack.',
  ],
  only_reply: ['Only reply', 'Answers commands in Slack. Never sends a message by itself.'],
  off: ['Off', 'Sends nothing about this project and does not answer questions about it.'],
};

const hours = Array.from({ length: 24 }, (_, hour) => hour);

export function BotCard({ project, integrations }: IntegrationCardProps) {
  const { bot: saved, channels, slackApp } = integrations;
  const [bot, setBot] = useState(saved);
  const change = useIntegrationChange(project.id);
  const isChanged = JSON.stringify(bot) !== JSON.stringify(saved);
  const hasChannel = channels.length > 0 || slackApp.hasChannel;
  const zones = [...new Set([bot.timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])];

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    change.mutate(async () => {
      const result = await api.updateBot(project.id, bot);
      showToast('Bot settings saved.');
      return result;
    });
  }

  return (
    <section className="pc-card" aria-labelledby="bot-title">
      <div className="pc-card__head">
        <h2 className="pc-card__title" id="bot-title">
          Bot
        </h2>
      </div>
      <form className="pc-card__body stack-sm" onSubmit={onSubmit}>
        <fieldset className="options">
          <legend className="visually-hidden">What the bot does</legend>
          {botModeSchema.options.map((mode) => (
            <label key={mode} className="option">
              <input
                type="radio"
                name="mode"
                checked={bot.mode === mode}
                onChange={() => setBot({ ...bot, mode })}
              />
              <span>
                <span className="body-strong">{modes[mode][0]}</span>
                <span className="small pc-muted option__text">{modes[mode][1]}</span>
              </span>
            </label>
          ))}
        </fieldset>
        {bot.mode === 'auto_remind' && (
          <>
            <div className="field-row">
              <Field label="Remind at">
                <select
                  className="pc-select pc-select--md"
                  value={bot.remindHour}
                  onChange={(event) => setBot({ ...bot, remindHour: Number(event.target.value) })}
                >
                  {hours.map((hour) => (
                    <option key={hour} value={hour}>
                      {`${String(hour).padStart(2, '0')}:00`}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Time zone">
                <select
                  className="pc-select pc-select--md"
                  value={bot.timeZone}
                  onChange={(event) => setBot({ ...bot, timeZone: event.target.value })}
                >
                  {zones.map((zone) => (
                    <option key={zone} value={zone}>
                      {zone.replaceAll('_', ' ')}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {!hasChannel && <p className="notice">Add a team channel first. Reminders have nowhere to go yet.</p>}
          </>
        )}
        <div>
          <Button type="submit" variant="primary" disabled={!isChanged || change.isPending}>
            {change.isPending ? 'Saving…' : 'Save bot settings'}
          </Button>
        </div>
      </form>
    </section>
  );
}
