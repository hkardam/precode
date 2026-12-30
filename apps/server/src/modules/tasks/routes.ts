import { createTaskSchema, messageSchema, moveTaskSchema, taskFilterSchema, updateTaskSchema } from '@cadence/contracts';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { idFrom, readBody, type AppEnv } from '../../lib/http.ts';
import { moveTask } from './move.ts';
import { getTask, numberFrom } from './repository.ts';
import { addComment, createTask, listTasks, replyToComment, resolveChangeRequest, updateTask } from './service.ts';

export function taskRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await listTasks(db, c.var.actor, taskFilterSchema.parse(c.req.query()))))
    .post('/', async (c) => c.json(await createTask(db, c.var.actor, await readBody(c, createTaskSchema)), 201))
    .get('/:key', async (c) => c.json(await getTask(db, c.var.actor, numberFrom(c.req.param('key')))))
    .patch('/:key', async (c) =>
      c.json(await updateTask(db, c.var.actor, c.req.param('key'), await readBody(c, updateTaskSchema))),
    )
    .post('/:key/move', async (c) =>
      c.json(await moveTask(db, c.var.actor, c.req.param('key'), await readBody(c, moveTaskSchema))),
    )
    .post('/:key/comments', async (c) =>
      c.json(await addComment(db, c.var.actor, c.req.param('key'), await readBody(c, messageSchema)), 201),
    );
}

export function commentRoutes(db: Db) {
  return new Hono<AppEnv>()
    .post('/:id/replies', async (c) =>
      c.json(
        await replyToComment(db, c.var.actor, idFrom(c.req.param('id'), 'Comment'), await readBody(c, messageSchema)),
        201,
      ),
    )
    .post('/:id/resolve', async (c) =>
      c.json(await resolveChangeRequest(db, c.var.actor, idFrom(c.req.param('id'), 'Comment'))),
    );
}
