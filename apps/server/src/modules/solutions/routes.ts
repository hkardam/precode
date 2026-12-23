import {
  atVersionSchema,
  createNoteSchema,
  messageSchema,
  requestChangesSchema,
  saveSolutionSchema,
} from '@cadence/contracts';
import { Hono } from 'hono';
import { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { notFound } from '../../lib/errors.ts';
import { readBody, type AppEnv } from '../../lib/http.ts';
import * as solutions from './service.ts';

/** Mounted under /tasks. */
export function solutionRoutes(db: Db) {
  return new Hono<AppEnv>()
    .put('/:key/solution', async (c) =>
      c.json(await solutions.saveSolution(db, c.var.actor, c.req.param('key'), await readBody(c, saveSolutionSchema))),
    )
    .post('/:key/submit', async (c) =>
      c.json(await solutions.submitSolution(db, c.var.actor, c.req.param('key'), await readBody(c, atVersionSchema))),
    )
    .post('/:key/withdraw', async (c) =>
      c.json(await solutions.withdrawSolution(db, c.var.actor, c.req.param('key'))),
    )
    .post('/:key/approve', async (c) =>
      c.json(await solutions.approveSolution(db, c.var.actor, c.req.param('key'), await readBody(c, atVersionSchema))),
    )
    .post('/:key/request-changes', async (c) =>
      c.json(
        await solutions.requestChanges(db, c.var.actor, c.req.param('key'), await readBody(c, requestChangesSchema)),
      ),
    )
    .post('/:key/revoke', async (c) => c.json(await solutions.revokeApproval(db, c.var.actor, c.req.param('key'))))
    .post('/:key/start', async (c) => c.json(await solutions.startWork(db, c.var.actor, c.req.param('key'))))
    .post('/:key/finish', async (c) => c.json(await solutions.finishWork(db, c.var.actor, c.req.param('key'))))
    .post('/:key/notes', async (c) =>
      c.json(await solutions.addNote(db, c.var.actor, c.req.param('key'), await readBody(c, createNoteSchema)), 201),
    );
}

function noteId(value: string): string {
  if (!z.uuid().safeParse(value).success) throw notFound('Note');
  return value;
}

export function noteRoutes(db: Db) {
  return new Hono<AppEnv>()
    .post('/:id/replies', async (c) =>
      c.json(
        await solutions.replyToNote(db, c.var.actor, noteId(c.req.param('id')), await readBody(c, messageSchema)),
        201,
      ),
    )
    .post('/:id/resolve', async (c) =>
      c.json(await solutions.resolveNote(db, c.var.actor, noteId(c.req.param('id')))),
    )
    .post('/:id/apply', async (c) =>
      c.json(
        await solutions.applySuggestion(db, c.var.actor, noteId(c.req.param('id')), await readBody(c, atVersionSchema)),
      ),
    );
}
