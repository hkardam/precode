import { drizzle, type PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';

export type Db = Pick<PostgresJsDatabase, 'select' | 'selectDistinct' | 'insert' | 'update' | 'delete' | 'execute' | 'transaction'>;

export function connect(url: string) {
  const client = postgres(url, { onnotice: () => {} });
  return { db: drizzle(client, { casing: 'snake_case' }) as Db, close: () => client.end() };
}
