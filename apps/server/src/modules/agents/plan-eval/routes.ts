import { atVersionSchema } from '@cadence/contracts';
import { Hono } from 'hono';
import type { Db } from '../../../db/client.ts';
import { readBody, type AppEnv } from '../../../lib/http.ts';
import type { AgentRunner } from '../runner.ts';
import { getPlanEval, startPlanEval } from './service.ts';

/** Mounted under /tasks. */
export function planEvalRoutes(db: Db, runner: AgentRunner) {
  return new Hono<AppEnv>()
    .get('/:key/plan-eval', async (c) => c.json(await getPlanEval(db, runner, c.var.actor, c.req.param('key'))))
    .post('/:key/plan-eval', async (c) =>
      c.json(
        await startPlanEval(db, runner, c.var.actor, c.req.param('key'), await readBody(c, atVersionSchema)),
        202,
      ),
    );
}
