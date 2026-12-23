import { getTableName, is, sql } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { config } from '../config.ts';
import { connect } from './client.ts';
import * as schema from './schema.ts';

const { hostname, pathname } = new URL(config.databaseUrl);
if (config.isProduction || !['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
  console.error('Only a local database can be emptied. Nothing was changed.');
  process.exit(1);
}
const name = pathname.slice(1);
if (!process.argv.includes('--yes')) {
  console.error(`This deletes every account, project and task in the local database “${name}”. It can't be undone.`);
  console.error('To go ahead, run: bun run db:reset --yes');
  process.exit(1);
}

const { db, close } = connect(config.databaseUrl);
const tables = Object.values(schema).filter((value) => is(value, PgTable));
await db.execute(
  sql`truncate ${sql.join(
    tables.map((table) => sql.identifier(getTableName(table))),
    sql`, `,
  )} restart identity cascade`,
);
await close();
console.log(`Emptied “${name}”. Create the first account in the web app.`);
