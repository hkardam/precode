import { createApp } from './app.ts';
import { config } from './config.ts';
import { connect } from './db/client.ts';
import { startDelivery } from './modules/notices/delivery.ts';
import { createSlack } from './modules/slack/index.ts';

const { db, close } = connect(config.databaseUrl);
const app = createApp({ db, webOrigin: config.webOrigin });
const server = Bun.serve({ port: config.port, hostname: config.host, fetch: (request) => app.fetch(request) });
console.log(`API listening on ${server.url}`);

const slack = config.slack && createSlack({ db, webOrigin: config.webOrigin, ...config.slack });
// The web app keeps working when Slack is down or its tokens are wrong.
slack?.start().then(
  () => console.log('Connected to Slack'),
  (error: unknown) => console.error('Could not connect to Slack:', error instanceof Error ? error.message : error),
);
const delivery = startDelivery(db, slack ? [slack.messenger] : []);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await server.stop();
    await delivery.stop();
    await slack?.stop();
    await close();
    process.exit(0);
  });
}
