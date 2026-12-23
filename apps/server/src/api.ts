import { createApp } from './app.ts';
import { config } from './config.ts';
import { connect } from './db/client.ts';

const { db, close } = connect(config.databaseUrl);
const app = createApp({ db, webOrigin: config.webOrigin });
const server = Bun.serve({ port: config.port, hostname: config.host, fetch: (request) => app.fetch(request) });
console.log(`API listening on ${server.url}`);

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, async () => {
    await server.stop();
    await close();
    process.exit(0);
  });
}
