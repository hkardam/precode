import { createApp } from './app.ts';
import { config } from './config.ts';
import { connect } from './db/client.ts';
import { sendOut, sendUntilStopped } from './lib/outbound.ts';
import { createSealer } from './lib/seal.ts';
import { createAgentRunner } from './modules/agents/runner.ts';
import { createLlm } from './modules/assistant/llm.ts';
import { createLiveBoards } from './modules/boards/live.ts';
import { startCalendarSync } from './modules/integrations/calendar.ts';
import { createChannelMessenger } from './modules/integrations/channels.ts';
import { createGoogle } from './modules/integrations/google.ts';
import { startReminders } from './modules/integrations/reminders.ts';
import { googleCallbackPath } from './modules/integrations/routes.ts';
import { startDelivery } from './modules/notices/delivery.ts';
import { createSlack } from './modules/slack/index.ts';

const { db, close } = connect(config.databaseUrl);
const { webOrigin, gitlabUrl } = config;
const sealer = createSealer(config.secretKey);
const google =
  config.google &&
  createGoogle({ ...config.google, redirectUri: `${webOrigin}${googleCallbackPath}`, send: sendOut });
const live = createLiveBoards({ db });
const llm = config.llm && createLlm({ ...config.llm, send: sendUntilStopped });
const agents = createAgentRunner({ db, llm });
// The web app keeps working when this fails.
await agents.recover().catch(console.error);
const app = createApp({
  db,
  live,
  webOrigin,
  integrations: { sealer, send: sendOut, google, gitlabUrl, hasSlackApp: config.slack !== null },
  llm,
  agents,
});
const server = Bun.serve({
  port: config.port,
  hostname: config.host,
  fetch: (request, server) => app.fetch(request, { server }),
  websocket: live.websocket,
});
console.log(`API listening on ${server.url}`);

const slack = config.slack && createSlack({ db, webOrigin, ...config.slack });
// The web app keeps working when Slack is down or its tokens are wrong.
slack?.start().then(
  () => console.log('Connected to Slack'),
  (error: unknown) => console.error('Could not connect to Slack:', error instanceof Error ? error.message : error),
);
const channels = createChannelMessenger({ db, sealer, send: sendOut }, { webOrigin });
const delivery = startDelivery(db, slack ? [slack.messenger, channels] : [channels]);
const reminders = startReminders(db);
const calendarSync = startCalendarSync({ db, sealer, google, webOrigin });

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    // Saves what is drawn. Browsers connect again by themselves.
    await live.stop();
    // Lets running requests finish. Limited, because Bun 1.3 never settles this once a WebSocket has been open.
    await Promise.race([server.stop(), Bun.sleep(3000)]);
    await Promise.all([agents.stop(), reminders.stop(), calendarSync.stop()]);
    await delivery.stop();
    await slack?.stop();
    await close();
    process.exit(0);
  });
}
