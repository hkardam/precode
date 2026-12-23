import type { Member, Project } from '@cadence/contracts';
import type { types } from '@slack/bolt';
import { z } from 'zod';
import type { Actor } from '../tasks/policy.ts';

/** Travels with a dialog, so its answer can be connected to the message it came from. */
const changesContext = z.object({ key: z.string(), version: z.number(), responseUrl: z.string().optional() });
const taskContext = z.object({ responseUrl: z.string().optional() });

export const readChangesContext = (metadata: string) => changesContext.parse(JSON.parse(metadata));
export const readTaskContext = (metadata: string) => taskContext.parse(JSON.parse(metadata));

const plain = (text: string): types.PlainTextElement => ({ type: 'plain_text', text });

export function changesDialog(context: z.infer<typeof changesContext>): types.ModalView {
  return {
    type: 'modal',
    callback_id: 'request_changes',
    private_metadata: JSON.stringify(context),
    title: plain('Request changes'),
    submit: plain('Request changes'),
    close: plain('Cancel'),
    blocks: [
      {
        type: 'input',
        block_id: 'text',
        label: plain(`What should change in ${context.key}?`),
        element: { type: 'plain_text_input', action_id: 'value', multiline: true, max_length: 3000 },
      },
    ],
  };
}

interface NewTask {
  title: string;
  actor: Actor;
  /** The projects this person can create tasks in. */
  projects: Project[];
  /** People can only be chosen once the project is known, because only its members can be. */
  chosen?: { projectId: string; members: Member[] };
  context: z.infer<typeof taskContext>;
}

export function newTaskDialog({ title, actor, projects, chosen, context }: NewTask): types.ModalView {
  return {
    type: 'modal',
    callback_id: 'new_task',
    private_metadata: JSON.stringify(context),
    title: plain('New task'),
    submit: plain('Create task'),
    close: plain('Cancel'),
    blocks: [
      {
        type: 'input',
        block_id: 'title',
        label: plain('Title'),
        element: {
          type: 'plain_text_input',
          action_id: 'value',
          max_length: 200,
          ...(title && { initial_value: title.slice(0, 200) }),
        },
      },
      {
        type: 'input',
        block_id: 'description',
        optional: true,
        label: plain('Description'),
        element: { type: 'plain_text_input', action_id: 'value', multiline: true, max_length: 3000 },
      },
      // Tells us when the project changes, so the people below it can follow.
      { ...select('projectId', 'Project', projects, chosen?.projectId), dispatch_action: true },
      ...(chosen ? peopleOf(chosen, actor) : []),
      {
        type: 'input',
        block_id: 'dueOn',
        optional: true,
        label: plain('Due'),
        element: { type: 'datepicker', action_id: 'value' },
      },
    ],
  };
}

function peopleOf({ projectId, members }: { projectId: string; members: Member[] }, actor: Actor) {
  const reviewers = members.filter((member) => member.can.review);
  // Slack keeps an answer while its block id stays the same. A new project must start with nobody chosen.
  return [
    select(
      `assigneeId:${projectId}`,
      'Assignee',
      members.filter((member) => member.can.write),
    ),
    select(
      `reviewerId:${projectId}`,
      'Reviewer',
      reviewers,
      reviewers.find((member) => member.id === actor.id)?.id,
    ),
  ];
}

type Choice = { id: string; name: string };

function select(blockId: string, label: string, choices: Choice[], selectedId?: string): types.InputBlock {
  const option = ({ id, name }: Choice) => ({ text: plain(name.slice(0, 75)), value: id });
  const selected = choices.find((choice) => choice.id === selectedId);
  const sorted = choices.toSorted((a, b) => a.name.localeCompare(b.name));
  // Slack allows 100 options in a menu, or in each of up to 100 groups.
  const groups = Array.from({ length: Math.ceil(sorted.length / 100) }, (_, i) => sorted.slice(i * 100, (i + 1) * 100));
  return {
    type: 'input',
    block_id: blockId,
    label: plain(label),
    element: {
      type: 'static_select',
      action_id: 'value',
      ...(selected && { initial_option: option(selected) }),
      ...(groups.length > 1
        ? {
            option_groups: groups.map((group) => ({
              label: plain(`${group[0]!.name.slice(0, 30)} to ${group.at(-1)!.name.slice(0, 30)}`),
              options: group.map(option),
            })),
          }
        : { options: sorted.map(option) }),
    },
  };
}

type State = Record<
  string,
  Record<string, { value?: string | null; selected_option?: { value: string } | null; selected_date?: string | null }>
>;

/** Every dialog names its inputs after their block, so answers read as { title, projectId, … }. */
export function readAnswers(state: State): Record<string, string | null> {
  return Object.fromEntries(
    Object.entries(state).map(([blockId, { value: input }]) => [
      fieldOf(blockId),
      input?.value ?? input?.selected_option?.value ?? input?.selected_date ?? null,
    ]),
  );
}

const fieldOf = (blockId: string) => blockId.split(':')[0]!;

/** Where to show what is wrong with a field. Slack drops errors about blocks that are not in the dialog. */
export function blockFor(state: State, field: string, fallback: string): string {
  return Object.keys(state).find((blockId) => fieldOf(blockId) === field) ?? fallback;
}
