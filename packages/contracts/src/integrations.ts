import { z } from 'zod';
import { userRefSchema } from './models.ts';

const timestamp = z.iso.datetime();

/** How much the bot says in chat about one project. */
export const botModeSchema = z.enum(['auto_remind', 'only_reply', 'off']);
export type BotMode = z.infer<typeof botModeSchema>;

export const timeZoneSchema = z
  .string()
  .max(60)
  .refine(
    (zone) => {
      try {
        new Intl.DateTimeFormat('en', { timeZone: zone });
        return true;
      } catch {
        return false;
      }
    },
    { message: 'Choose a time zone from the list' },
  );

export const botSettingsSchema = z.object({
  mode: botModeSchema,
  /** When the reminder goes out on working days, in the project's time zone. */
  remindHour: z.number().int().min(0).max(23),
  timeZone: timeZoneSchema,
});
export type BotSettings = z.infer<typeof botSettingsSchema>;

/** Channels are reached through an address the chat app hands out, so no app has to be installed. */
export const channelKindSchema = z.enum(['slack', 'google_chat', 'discord']);
export type ChannelKind = z.infer<typeof channelKindSchema>;

export const channelKindLabels: Record<ChannelKind, string> = {
  slack: 'Slack',
  google_chat: 'Google Chat',
  discord: 'Discord',
};

/** Only these addresses are ever called, so a channel can't point the server at something else. */
const webhookShapes: Record<ChannelKind, { host: string; path: RegExp }> = {
  slack: { host: 'hooks.slack.com', path: /^\/services\/.+/ },
  google_chat: { host: 'chat.googleapis.com', path: /^\/v1\/spaces\/[^/]+\/messages$/ },
  discord: { host: 'discord.com', path: /^\/api\/webhooks\/\d+\/[\w-]+$/ },
};

/** Which chat app a webhook address belongs to, or null when it is none that we know. */
export function channelKindOf(address: string): ChannelKind | null {
  if (!URL.canParse(address)) return null;
  const url = new URL(address);
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;
  return (
    channelKindSchema.options.find(
      (kind) => webhookShapes[kind].host === url.hostname && webhookShapes[kind].path.test(url.pathname),
    ) ?? null
  );
}

export const addChannelSchema = z.object({
  name: z.string().trim().min(1).max(80),
  /** The server only accepts addresses that channelKindOf knows. */
  webhookUrl: z.string().trim().max(2000),
});
export type AddChannelInput = z.input<typeof addChannelSchema>;

export const trackerProviderSchema = z.enum(['github', 'gitlab']);
export type TrackerProvider = z.infer<typeof trackerProviderSchema>;

export const trackerProviderLabels: Record<TrackerProvider, string> = { github: 'GitHub', gitlab: 'GitLab' };

export const addTrackerSchema = z
  .object({
    provider: trackerProviderSchema,
    /** Like "owner/repo". GitLab groups can be nested deeper. */
    path: z
      .string()
      .trim()
      .max(200)
      .regex(/^(?!\.+\/)[\w.-]+(\/(?!\.+(\/|$))[\w.-]+)+$/, 'Write the repository as owner/name'),
    /** Not needed for public repositories. */
    token: z.string().trim().max(500).optional(),
  })
  .refine(({ provider, path }) => provider !== 'github' || path.split('/').length === 2, {
    message: 'Write the repository as owner/name',
    path: ['path'],
  });
export type AddTrackerInput = z.input<typeof addTrackerSchema>;

export const importIssuesSchema = z.object({ assigneeId: z.uuid(), reviewerId: z.uuid() });
export type ImportIssuesInput = z.input<typeof importIssuesSchema>;

export const importResultSchema = z.object({
  imported: z.number(),
  /** Already imported earlier. */
  known: z.number(),
  /** There were more open issues than one import reads. */
  isPartial: z.boolean(),
});
export type ImportResult = z.infer<typeof importResultSchema>;

/** Secrets such as webhook addresses and access tokens are never sent back. */
export const integrationsSchema = z.object({
  bot: botSettingsSchema,
  channels: z.array(z.object({ id: z.uuid(), kind: channelKindSchema, name: z.string() })),
  /** The Cadence app in Slack, which can also answer. Channels are linked from Slack itself. */
  slackApp: z.object({ isAvailable: z.boolean(), hasChannel: z.boolean() }),
  calendar: z.object({
    isAvailable: z.boolean(),
    connection: z
      .object({
        connectedBy: userRefSchema,
        connectedAt: timestamp,
        syncedAt: timestamp.nullable(),
        /** Why it stopped updating, if it did. */
        problem: z.string().nullable(),
      })
      .nullable(),
  }),
  trackers: z.array(
    z.object({
      id: z.uuid(),
      provider: trackerProviderSchema,
      path: z.string(),
      hasToken: z.boolean(),
      importedAt: timestamp.nullable(),
    }),
  ),
});
export type Integrations = z.infer<typeof integrationsSchema>;
export type Tracker = Integrations['trackers'][number];
