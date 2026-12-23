import { createTokenSchema } from '@cadence/contracts';
import { Hono } from 'hono';
import { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { notFound } from '../../lib/errors.ts';
import { readBody, type AppEnv } from '../../lib/http.ts';
import { createCheckToken, listTokens, revokeToken } from './tokens.ts';

export function tokenRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await listTokens(db, c.var.actor)))
    .post('/', async (c) => {
      const { name } = await readBody(c, createTokenSchema);
      return c.json(await createCheckToken(db, c.var.actor, name), 201);
    })
    .delete('/:id', async (c) => {
      const id = c.req.param('id');
      if (!z.uuid().safeParse(id).success) throw notFound('Token');
      await revokeToken(db, c.var.actor, id);
      return c.body(null, 204);
    });
}
