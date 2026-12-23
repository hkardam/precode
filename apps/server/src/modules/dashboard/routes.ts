import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import type { AppEnv } from '../../lib/http.ts';
import { getDashboard } from './service.ts';

export function dashboardRoutes(db: Db) {
  return new Hono<AppEnv>().get('/', async (c) => c.json(await getDashboard(db, c.var.actor)));
}
