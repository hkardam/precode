import { channelKindLabels, channelKindOf, type addChannelSchema, type ChannelKind } from '@cadence/contracts';
import { and, count, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { channels } from '../../db/schema.ts';
import { conflict, invalid, notFound } from '../../lib/errors.ts';
import type { Send } from '../../lib/outbound.ts';
import type { Sealer } from '../../lib/seal.ts';
import type { Messenger } from '../notices/delivery.ts';
import type { Notice } from '../notices/notices.ts';
import { assertMaintains, projectOf } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';

const maxChannels = 10;
const maxItems = 15;
const purpose = 'channel';

interface Style {
  /** Keeps what people wrote from acting as markup, where <!channel> or @everyone would notify everyone. */
  escape: (text: string) => string;
  bold: (text: string) => string;
  link: (url: string, label: string) => string;
  body: (text: string) => object;
}

const styles: Record<ChannelKind, Style> = {
  slack: {
    escape: (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    bold: (text) => `*${text}*`,
    link: (url, label) => `<${url}|${label}>`,
    body: (text) => ({ text, unfurl_links: false }),
  },
  google_chat: {
    // Google Chat has no way to escape these, so they are swapped for lookalikes.
    escape: (text) => text.replace(/</g, '‹').replace(/>/g, '›'),
    bold: (text) => `*${text}*`,
    link: (url, label) => `<${url}|${label}>`,
    body: (text) => ({ text }),
  },
  discord: {
    escape: (text) => text.replace(/[\\`*_~|[\]()<>#@]/g, '\\$&'),
    bold: (text) => `**${text}**`,
    link: (url, label) => `[${label}](<${url}>)`,
    body: (text) => ({ content: text, allowed_mentions: { parse: [] } }),
  },
};

/** What a project's channels hear. Personal messages need an app that knows who people are. */
function render(notice: Notice, webOrigin: string, { escape, bold, link }: Style): string | null {
  if (notice.kind === 'board' || !('projectId' in notice.to)) return null;
  const task = ({ key, title }: { key: string; title: string }) =>
    `${link(`${webOrigin}/tasks/${key}`, key)} ${escape(title)}`;
  if (notice.kind === 'reminder') {
    const { project, items } = notice;
    const hidden = items.length - maxItems;
    return [
      bold(`Today in ${escape(project.name)}`),
      ...items.slice(0, maxItems).map((item) => `• ${task(shortened(item))} (${escape(item.reason)})`),
      ...(hidden > 0 ? [`And ${hidden} more ${link(`${webOrigin}/projects/${project.id}/issues`, 'in Cadence')}.`] : []),
    ].join('\n');
  }
  return `${escape(notice.by.name)} approved ${escape(notice.task.assignee.name)}’s solution. It is ready for agents.\n${task(notice.task)}`;
}

/** Discord takes 2,000 characters at most. */
const shortened = ({ key, title }: { key: string; title: string }) => ({
  key,
  title: title.length > 50 ? `${title.slice(0, 49)}…` : title,
});

/** False when the address no longer works. Throws when trying again may help. */
async function post(send: Send, url: string, body: object): Promise<boolean> {
  const response = await send(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.ok) return true;
  if (response.status === 429 || response.status >= 500) {
    throw new Error(`A chat channel did not accept a message (${response.status})`);
  }
  return false;
}

export interface ChannelOptions {
  db: Db;
  sealer: Sealer;
  send: Send;
}

export async function addChannel(
  { db, sealer, send }: ChannelOptions,
  actor: Actor,
  projectId: string,
  { name, webhookUrl }: z.output<typeof addChannelSchema>,
): Promise<void> {
  await assertMaintains(db, actor, projectId, 'connect channels');
  const { project } = await projectOf(db, actor, projectId);
  const kind = channelKindOf(webhookUrl);
  if (!kind) throw invalid('This is not a webhook address from Slack, Google Chat or Discord.');
  const [existing] = await db.select({ total: count() }).from(channels).where(eq(channels.projectId, projectId));
  if (existing && existing.total >= maxChannels) throw conflict('too_many', `A project can have ${maxChannels} channels.`);

  // Posting first means a wrong address is never saved.
  const { escape, body } = styles[kind];
  const text = `${escape(actor.name)} connected this channel to ${escape(project.name)} in Cadence.`;
  const works = await post(send, webhookUrl, body(text)).catch(() => false);
  if (!works) {
    throw conflict('no_answer', `${channelKindLabels[kind]} did not accept a test message. Check the address and try again.`);
  }
  await db.insert(channels).values({ projectId, kind, name, webhookSealed: sealer.seal(webhookUrl, purpose) });
}

export async function removeChannel(db: Db, actor: Actor, projectId: string, id: string): Promise<void> {
  await assertMaintains(db, actor, projectId, 'disconnect channels');
  const removed = await db
    .delete(channels)
    .where(and(eq(channels.id, id), eq(channels.projectId, projectId)))
    .returning({ id: channels.id });
  if (!removed.length) throw notFound('Channel');
}

export function createChannelMessenger(
  { db, sealer, send }: ChannelOptions,
  { webOrigin, logError = console.error }: { webOrigin: string; logError?: (error: unknown) => void },
): Messenger {
  return {
    name: 'channel',
    async receivers(notice) {
      if (!('projectId' in notice.to)) return [];
      const found = await db
        .select({ id: channels.id })
        .from(channels)
        .where(eq(channels.projectId, notice.to.projectId));
      return found.map(({ id }) => id);
    },
    async send(notice, receiver) {
      const [channel] = await db.select().from(channels).where(eq(channels.id, receiver));
      if (!channel) return;
      const style = styles[channel.kind];
      const text = render(notice, webOrigin, style);
      if (text === null) return;
      const arrived = await post(send, sealer.open(channel.webhookSealed, purpose), style.body(text));
      if (!arrived) logError(new Error(`The ${channel.kind} channel ${channel.id} no longer accepts messages`));
    },
  };
}
