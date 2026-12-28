import { createTaskSchema, messageSchema, type TaskSummary } from '@cadence/contracts';
import { App, LogLevel, type RespondFn } from '@slack/bolt';
import { z, ZodError } from 'zod';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../lib/errors.ts';
import { getDashboard } from '../dashboard/service.ts';
import { assertBotOn, silentProjects } from '../integrations/bot.ts';
import { listMembers } from '../members/service.ts';
import type { Messenger } from '../notices/delivery.ts';
import { projectOf } from '../projects/access.ts';
import { listProjects } from '../projects/service.ts';
import { approveSolution, requestChanges } from '../solutions/service.ts';
import type { Actor } from '../tasks/policy.ts';
import { getTask, numberFrom } from '../tasks/repository.ts';
import { createTask } from '../tasks/service.ts';
import { channelOf, linkChannel, projectsIn, unlinkChannel } from './channels.ts';
import { blockFor, changesDialog, newTaskDialog, readAnswers, readChangesContext, readTaskContext } from './dialogs.ts';
import { keepSlackAlive } from './keep-alive.ts';
import { createMessages, escape, plainMessage, type Message } from './messages.ts';
import { createPeople, slackErrorCode } from './people.ts';

export interface SlackOptions {
  db: Db;
  webOrigin: string;
  botToken: string;
  appToken: string;
  /** Only for tests, which run against a stand-in for Slack. */
  apiUrl?: string;
  logError?: (error: unknown) => void;
}

const help = [
  '`/cadence tasks` shows your tasks and reviews',
  '`/cadence ready` lists approved solutions that nobody has started',
  '`/cadence review CAD-123` shows a solution, with buttons to approve it or request changes',
  '`/cadence new <title>` creates a task',
  '`/cadence link <project>` posts a project’s updates in this channel',
  '`/cadence unlink` stops them',
].join('\n');

/** What Slack answers when a message can never arrive, so trying again is pointless. */
const undeliverable = new Set([
  'channel_not_found',
  'not_in_channel',
  'is_archived',
  'restricted_action',
  'cannot_dm_bot',
  'user_disabled',
  'messages_tab_disabled',
  'msg_blocks_too_long',
  'invalid_blocks',
]);

/** Turns Slack commands and buttons into the same service calls the web app makes. No rules live here. */
export function createSlack({ db, webOrigin, botToken, appToken, apiUrl, logError = console.error }: SlackOptions) {
  keepSlackAlive();
  const app = new App({
    token: botToken,
    appToken,
    // Slack is reached from here, so the server needs no public address.
    socketMode: true,
    deferInitialization: true,
    logLevel: LogLevel.ERROR,
    clientOptions: { retryConfig: { retries: 2 }, ...(apiUrl && { slackApiUrl: apiUrl }) },
  });
  const people = createPeople(db, app.client);
  const messages = createMessages(webOrigin);

  /** Our own errors are written for people. Anything else is logged, and only apologised for. */
  function explain(error: unknown): string {
    if (error instanceof AppError) return error.message;
    if (error instanceof ZodError) return error.issues[0]?.message ?? 'That was not valid.';
    logError(error);
    return 'Something went wrong on our side. Try again in a moment.';
  }

  /** Runs after Slack got its receipt, and answers only the person who asked. */
  async function answer(respond: RespondFn, work: () => Promise<Message | null>) {
    let message: Message | null;
    try {
      message = await work();
    } catch (error) {
      message = plainMessage(escape(explain(error)));
    }
    if (message) await respond({ ...message, response_type: 'ephemeral', replace_original: false });
  }

  const projectsToWorkIn = async (actor: Actor) => {
    const silent = await silentProjects(db);
    return (await listProjects(db, actor)).filter(({ id, can }) => can.createTasks && !silent.has(id));
  };
  /** Leaves out projects where the bot is turned off. */
  const audible = async (tasks: TaskSummary[]) => {
    const silent = await silentProjects(db);
    return tasks.filter(({ project }) => !silent.has(project.id));
  };
  const choose = async (actor: Actor, projectId: string) => ({
    projectId,
    members: await listMembers(db, actor, projectId),
  });

  async function readTask(slackUserId: string, key: string) {
    const task = await getTask(db, await people.actor(slackUserId), numberFrom(key));
    await assertBotOn(db, task.project);
    return task;
  }

  app.command('/cadence', async ({ command, ack, respond, client }) => {
    await ack();
    const [, name = '', rest = ''] = /^\s*(\S*)\s*(.*)$/s.exec(command.text) ?? [];
    await answer(respond, async () => {
      switch (name.toLowerCase()) {
        case 'tasks': {
          const { toReview, mine } = await getDashboard(db, await people.actor(command.user_id));
          const blocks = [
            ...messages.taskList('Waiting for your review', await audible(toReview), true),
            ...messages.taskList('Assigned to you', await audible(mine)),
          ];
          return blocks.length ? { text: 'Your tasks', blocks } : plainMessage('Nothing is waiting for you.');
        }
        case 'ready': {
          const ready = await audible((await getDashboard(db, await people.actor(command.user_id))).ready);
          return ready.length
            ? { text: 'Ready for agents', blocks: messages.taskList('Ready for agents', ready) }
            : plainMessage('No approved solutions are waiting to be started.');
        }
        // Approving needs a look at the solution first, so both words show it.
        case 'review':
        case 'approve':
          return messages.reviewCard(await readTask(command.user_id, rest.trim()));
        case 'new': {
          const actor = await people.actor(command.user_id);
          const [projects, linked] = await Promise.all([
            projectsToWorkIn(actor),
            projectsIn(db, command.channel_id),
          ]);
          if (!projects.length) return plainMessage('You have no project to create tasks in. Start one in Cadence first.');
          // Suggests the channel's project, or the only one there is. Otherwise the person has to choose.
          const inChannel = projects.filter(({ id }) => linked.includes(id));
          const [project, another] = inChannel.length ? inChannel : projects;
          const chosen = project && !another ? await choose(actor, project.id) : undefined;
          const title = rest.trim().replace(/^["“](.*)["”]$/s, '$1');
          const context = { responseUrl: command.response_url };
          await client.views.open({
            trigger_id: command.trigger_id,
            view: newTaskDialog({ title, actor, projects, chosen, context }),
          });
          return null;
        }
        case 'link': {
          if (command.channel_id.startsWith('D')) return plainMessage('Run this in the channel that should get the updates.');
          const actor = await people.actor(command.user_id);
          await linkChannel(db, actor, command.channel_id, rest.trim(), async (project) => {
            const text = `${escape(actor.name)} linked *${escape(project.name)}* to this channel. Approved solutions will be posted here.`;
            await client.chat
              .postMessage({ channel: command.channel_id, ...plainMessage(text) })
              .catch((error: unknown) => {
                if (!undeliverable.has(slackErrorCode(error) ?? '')) throw error;
                throw new AppError(409, 'not_in_channel', 'I can’t post here yet. Type /invite @Cadence, then try again.');
              });
          });
          return null;
        }
        case 'unlink': {
          const names = await unlinkChannel(db, await people.actor(command.user_id), command.channel_id);
          return plainMessage(
            names.length ? `Updates for ${escape(names.join(', '))} no longer come here.` : 'No project is linked to this channel.',
          );
        }
        default:
          return plainMessage(help);
      }
    });
  });

  // Links are buttons too, and Slack expects a receipt for every press.
  app.action('open', ({ ack }) => ack());

  app.action({ type: 'block_actions', action_id: 'review' }, async ({ ack, action, body, respond }) => {
    await ack();
    await answer(respond, async () => messages.reviewCard(await readTask(body.user.id, buttonValue(action))));
  });

  app.action({ type: 'block_actions', action_id: 'approve' }, async ({ ack, action, body, respond }) => {
    await ack();
    await answer(respond, async () => {
      const { key, version } = readChangesContext(buttonValue(action));
      const actor = await people.actor(body.user.id);
      await readTask(body.user.id, key);
      try {
        const task = await approveSolution(db, actor, key, { version });
        await respond({ ...messages.outcome(task, 'You approved this solution.'), replace_original: true });
        return null;
      } catch (error) {
        if (!(error instanceof AppError) || error.code !== 'stale_version') throw error;
        // Show the new text, so approving it is again an informed decision.
        const latest = await getTask(db, actor, numberFrom(key));
        return messages.reviewCard(latest, 'The solution changed since this message. Here is the latest version.');
      }
    });
  });

  app.action({ type: 'block_actions', action_id: 'request_changes' }, async ({ ack, action, body, client, respond }) => {
    await ack();
    await answer(respond, async () => {
      const { key, version } = readChangesContext(buttonValue(action));
      await client.views.open({
        trigger_id: body.trigger_id,
        view: changesDialog({ key, version, responseUrl: body.response_url }),
      });
      return null;
    });
  });

  /** Updates the message a dialog came from. It can be too old to change, which must not undo what was just done. */
  const followUp = async (url: string | undefined, body: object) => {
    if (!url) return;
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    }).catch(() => null);
    if (!response?.ok) logError(new Error(`Slack did not accept a follow-up message (${response?.status ?? 'offline'}).`));
  };

  app.view('request_changes', async ({ ack, body, view }) => {
    const { key, version, responseUrl } = readChangesContext(view.private_metadata);
    let message: Message;
    try {
      const { text } = messageSchema.parse(readAnswers(view.state.values));
      await readTask(body.user.id, key);
      const task = await requestChanges(db, await people.actor(body.user.id), key, { version, text });
      message = messages.outcome(task, 'You requested changes.');
    } catch (error) {
      await ack({ response_action: 'errors', errors: { text: explain(error) } });
      return;
    }
    await ack();
    await followUp(responseUrl, { ...message, replace_original: true });
  });

  // Another project was chosen in the new task dialog. What was typed so far stays.
  app.action({ type: 'block_actions', block_id: 'projectId' }, async ({ ack, action, body, client }) => {
    await ack();
    const { view } = body;
    if (!view) return;
    const { selected_option: option } = z.object({ selected_option: z.object({ value: z.string() }) }).parse(action);
    const actor = await people.actor(body.user.id);
    const [projects, chosen] = await Promise.all([projectsToWorkIn(actor), choose(actor, option.value)]);
    const context = readTaskContext(view.private_metadata);
    await client.views
      // The hash makes Slack refuse this when a later choice got there first.
      .update({ view_id: view.id, hash: view.hash, view: newTaskDialog({ title: '', actor, projects, chosen, context }) })
      .catch((error: unknown) => {
        if (!['hash_conflict', 'not_found'].includes(slackErrorCode(error) ?? '')) throw error;
      });
  });

  app.view('new_task', async ({ ack, body, view }) => {
    let message: Message;
    try {
      const { description, ...answers } = readAnswers(view.state.values);
      const input = createTaskSchema.parse({ ...answers, description: description ?? '' });
      const actor = await people.actor(body.user.id);
      const { project } = await projectOf(db, actor, input.projectId);
      await assertBotOn(db, project);
      const task = await createTask(db, actor, input);
      message = messages.outcome(task, `Created, and assigned to ${escape(task.assignee.name)}.`);
    } catch (error) {
      const field = error instanceof ZodError ? String(error.issues[0]?.path[0] ?? 'title') : 'reviewerId';
      const block = blockFor(view.state.values, field, 'projectId');
      const problem = block === 'projectId' && field !== 'projectId' ? 'Choose an assignee and a reviewer.' : explain(error);
      await ack({ response_action: 'errors', errors: { [block]: problem } });
      return;
    }
    await ack();
    await followUp(readTaskContext(view.private_metadata).responseUrl, { ...message, response_type: 'ephemeral' });
  });

  app.error(async (error) => logError(error));

  const messenger: Messenger = {
    name: 'slack',
    async send(notice) {
      const channel =
        'person' in notice.to
          ? await people.slackId(notice.to.person.email)
          : await channelOf(db, notice.to.projectId);
      if (!channel) return;
      try {
        await app.client.chat.postMessage({
          channel,
          ...messages.notice(notice),
          unfurl_links: false,
          unfurl_media: false,
        });
      } catch (error) {
        if (!undeliverable.has(slackErrorCode(error) ?? '')) throw error;
        logError(new Error(`Slack can't deliver to ${channel}: ${slackErrorCode(error)}`));
      }
    },
  };

  return {
    messenger,
    async start() {
      await app.init();
      await app.start();
    },
    stop: () => app.stop(),
  };
}

const buttonValue = (action: unknown) => z.object({ value: z.string() }).parse(action).value;
