import {
  isSectionEmpty,
  sectionText,
  statusLabels,
  type Section,
  type TaskDetail,
  type TaskSummary,
} from '@cadence/contracts';
import type { types } from '@slack/bolt';
import type { BoardNotice, Notice, ReminderNotice } from '../notices/notices.ts';

type Block = types.KnownBlock;
type RichText = types.RichTextBlock;
type RichElement = RichText['elements'][number];

export interface Message {
  /** Shown in notifications and read by screen readers. */
  text: string;
  blocks: Block[];
}

/** Slack rejects messages over about 13,000 characters or 50 blocks. This leaves room for the rest of the message. */
const maxSolutionLength = 9000;
const maxSections = 35;
const maxRows = 15;

/** Makes text safe inside Slack's own markup, where <!channel> would notify everyone. */
export const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const shorten = (text: string, length: number) => (text.length > length ? `${text.slice(0, length - 1)}…` : text);

const dueFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const due = (task: TaskSummary) => (task.dueOn ? ` · due ${dueFormat.format(new Date(task.dueOn))}` : '');

const section = (text: string): Block => ({ type: 'section', text: { type: 'mrkdwn', text: shorten(text, 3000) } });
const context = (text: string): Block => ({
  type: 'context',
  elements: [{ type: 'mrkdwn', text: shorten(text, 3000) }],
});

export const plainMessage = (text: string): Message => ({ text, blocks: [section(text)] });

export function createMessages(webOrigin: string) {
  const url = (task: { key: string }) => `${webOrigin}/tasks/${task.key}`;
  const link = (task: { key: string; title: string }) => `<${url(task)}|${task.key}> *${escape(task.title)}*`;
  const openButton = (task: TaskSummary): types.Button => ({
    type: 'button',
    action_id: 'open',
    text: { type: 'plain_text', text: 'Open in Cadence' },
    url: url(task),
  });

  function taskList(title: string, tasks: TaskSummary[], withReview = false): Block[] {
    if (!tasks.length) return [];
    const rows = tasks.slice(0, maxRows).map((task): Block => ({
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `${link(task)}\n${statusLabels[task.status]} · ${escape(task.project.name)}${due(task)}`,
      },
      ...(withReview && {
        accessory: {
          type: 'button',
          action_id: 'review',
          text: { type: 'plain_text', text: 'Review' },
          value: task.key,
        },
      }),
    }));
    const hidden = tasks.length - rows.length;
    return [
      section(`*${title}*`),
      ...rows,
      ...(hidden > 0 ? [context(`And ${hidden} more <${webOrigin}/tasks|in Cadence>.`)] : []),
    ];
  }

  /** The solution with review buttons, if this person may review it and all of it fits on screen. */
  function reviewCard(task: TaskDetail, intro?: string): Message {
    const solution = renderSolution(task.sections);
    const openNotes = task.notes.filter((note) => !note.resolved).length;
    const value = JSON.stringify({ key: task.key, version: task.version });
    const canReview = task.can.review && !solution.isCut;
    const buttons: types.Button[] = canReview
      ? [
          {
            type: 'button',
            action_id: 'approve',
            style: 'primary',
            text: { type: 'plain_text', text: 'Approve' },
            value,
          },
          {
            type: 'button',
            action_id: 'request_changes',
            text: { type: 'plain_text', text: 'Request changes' },
            value,
          },
          openButton(task),
        ]
      : [openButton(task)];
    const remarks = [
      openNotes && `${openNotes} open review ${openNotes === 1 ? 'note' : 'notes'}.`,
      solution.isCut && 'This solution is too long for Slack. Open it to read the rest and review it.',
    ].filter(Boolean);
    return {
      text: [intro, task.key, escape(task.title)].filter(Boolean).join(' '),
      blocks: [
        section([intro, link(task)].filter(Boolean).join('\n')),
        context(
          `${statusLabels[task.status]} · ${escape(task.project.name)} · solution by ${escape(task.assignee.name)}${due(task)}`,
        ),
        ...solution.blocks,
        ...(remarks.length ? [context(remarks.join(' '))] : []),
        { type: 'actions', elements: buttons },
      ],
    };
  }

  /** Replaces a review card once someone has decided, so its buttons can't be pressed twice. */
  const outcome = (task: TaskSummary, text: string): Message => ({
    text,
    blocks: [section(`${text}\n${link(task)}`), { type: 'actions', elements: [openButton(task)] }],
  });

  function reminder({ project, items }: ReminderNotice): Message {
    const rows = items.slice(0, maxRows).map((item) => `• ${link(item)} (${escape(item.reason)})`);
    const hidden = items.length - rows.length;
    const title = `Today in ${escape(project.name)}`;
    return {
      text: title,
      blocks: [
        section(`*${title}*`),
        ...rows.map(section),
        ...(hidden > 0 ? [context(`And ${hidden} more <${webOrigin}/projects/${project.id}/issues|in Cadence>.`)] : []),
      ],
    };
  }

  function boardInvite({ by, board }: BoardNotice): Message {
    const text = `${escape(by.name)} invited you to a whiteboard.`;
    const url = `${webOrigin}/boards/${board.id}`;
    return {
      text: `${text} ${escape(board.name)}`,
      blocks: [
        section(`${text}\n<${url}|${escape(board.name)}> · ${escape(board.projectName)}`),
        {
          type: 'actions',
          elements: [
            { type: 'button', action_id: 'open', text: { type: 'plain_text', text: 'Open whiteboard' }, url },
          ],
        },
      ],
    };
  }

  function notice(given: Notice): Message {
    if (given.kind === 'reminder') return reminder(given);
    if (given.kind === 'board') return boardInvite(given);
    const { kind, to, by, task, text } = given;
    const name = escape(by.name);
    const quote = text ? `\n${quoted(text)}` : '';
    const simple = (sentence: string): Message => ({
      text: `${sentence} ${task.key} ${escape(task.title)}`,
      blocks: [section(`${sentence}\n${link(task)}${quote}`), { type: 'actions', elements: [openButton(task)] }],
    });
    switch (kind) {
      case 'assigned':
        return simple(`${name} assigned you a task${due(task)}.`);
      case 'review':
        return reviewCard(task, `${name} submitted a solution for your review.`);
      case 'changes_requested':
        return simple(`${name} requested changes to your solution.`);
      case 'mentioned':
        return simple(`${name} mentioned you.`);
      case 'approved':
        return simple(
          'person' in to
            ? `${name} approved your solution.`
            : `${name} approved ${escape(task.assignee.name)}’s solution. It is ready for agents.`,
        );
    }
  }

  return { link, taskList, reviewCard, outcome, notice };
}
export type Messages = ReturnType<typeof createMessages>;

const quoted = (text: string) =>
  shorten(text.trim(), 1500)
    .split('\n')
    .map((line) => `> ${escape(line)}`)
    .join('\n');

/** Uses rich text, which Slack shows literally, so nothing written in a solution can act as markup. */
export function renderSolution(sections: Section[]): { blocks: RichText[]; isCut: boolean } {
  const blocks: RichText[] = [];
  let length = 0;
  for (const part of sections) {
    if (isSectionEmpty(part)) continue;
    length += part.title.length + sectionText(part).length + (part.type === 'diagram' ? part.caption.length : 0);
    if (length > maxSolutionLength || blocks.length === maxSections) return { blocks, isCut: true };
    blocks.push({
      type: 'rich_text',
      elements: [
        ...(part.title ? [paragraph([{ type: 'text', text: part.title, style: { bold: true } }])] : []),
        ...renderBody(part),
      ],
    });
  }
  return { blocks, isCut: false };
}

type Inline = types.RichTextSection['elements'];
const paragraph = (elements: Inline): RichElement => ({ type: 'rich_text_section', elements });

function renderBody(part: Section): RichElement[] {
  switch (part.type) {
    case 'text':
      return [paragraph(inline(part.body))];
    case 'callout':
      return [{ type: 'rich_text_quote', elements: inline(part.body) }];
    case 'checklist':
      return [
        {
          type: 'rich_text_list',
          style: 'bullet',
          elements: part.items
            .filter((item) => item.text.trim())
            .map((item) => ({
              type: 'rich_text_section',
              elements: [{ type: 'text', text: item.done ? '[x] ' : '[ ] ' }, ...inline(item.text)],
            })),
        },
      ];
    case 'code':
    case 'diagram':
      return [
        { type: 'rich_text_preformatted', elements: [{ type: 'text', text: part.body }] },
        ...(part.type === 'diagram' && part.caption ? [paragraph([{ type: 'text', text: part.caption }])] : []),
      ];
  }
}

const inline = (text: string): Inline =>
  text
    .split(/(`[^`]+`)/)
    .filter(Boolean)
    .map((piece) =>
      /^`[^`]+`$/.test(piece)
        ? { type: 'text', text: piece.slice(1, -1), style: { code: true } }
        : { type: 'text', text: piece },
    );
