import { createTokenSchema } from '@cadence/contracts';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { idFrom, readBody, type AppEnv } from '../../lib/http.ts';
import { createToken, listTokens, revokeToken } from './tokens.ts';

export function tokenRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await listTokens(db, c.var.actor)))
    .post('/', async (c) => {
      const { name } = await readBody(c, createTokenSchema);
      return c.json(await createToken(db, c.var.actor, 'check', name), 201);
    })
    .delete('/:id', async (c) => {
      await revokeToken(db, c.var.actor, idFrom(c.req.param('id'), 'Token'));
      return c.body(null, 204);
    });
}
