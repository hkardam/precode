import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import type { AppEnv } from '../../lib/http.ts';
import { listMembers } from './service.ts';

export function memberRoutes(db: Db) {
  return new Hono<AppEnv>().get('/', async (c) => c.json(await listMembers(db)));
}
