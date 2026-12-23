import { checkSchema } from '@cadence/contracts';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { readBody, type AppEnv } from '../../lib/http.ts';
import { requireActor } from '../auth/routes.ts';
import { checkChange } from './service.ts';

/** The one place a check token works, so a leaked CI variable gives away very little. */
export function checkRoutes(db: Db) {
  return new Hono<AppEnv>()
    .use(requireActor(db, 'check'))
    .post('/', async (c) => c.json(await checkChange(db, c.var.actor, await readBody(c, checkSchema))));
}
