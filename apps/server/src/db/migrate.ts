import { config } from '../config.ts';
import { applyMigrations } from './migrations.ts';

await applyMigrations(config.databaseUrl);
console.log('Database is up to date.');
