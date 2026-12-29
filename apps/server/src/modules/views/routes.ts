import { createViewSchema, updateViewSchema } from '@cadence/contracts';
import { Hono, type Context } from 'hono';
import type { Db } from '../../db/client.ts';
import { idFrom, projectIdFrom as projectId, readBody, type AppEnv } from '../../lib/http.ts';
import { createView, deleteView, listViews, updateView } from './service.ts';

const viewId = (c: Context) => idFrom(c.req.param('id') ?? '', 'View');

/** Mounted under /projects/:projectId. */
export function viewRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/views', async (c) => c.json(await listViews(db, c.var.actor, projectId(c))))
    .post('/views', async (c) =>
      c.json(await createView(db, c.var.actor, projectId(c), await readBody(c, createViewSchema)), 201),
    )
    .patch('/views/:id', async (c) =>
      c.json(await updateView(db, c.var.actor, projectId(c), viewId(c), await readBody(c, updateViewSchema))),
    )
    .delete('/views/:id', async (c) => {
      await deleteView(db, c.var.actor, projectId(c), viewId(c));
      return c.body(null, 204);
    });
}
