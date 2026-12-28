import { addPersonSchema, updateMemberSchema } from '@cadence/contracts';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { idFrom, projectIdFrom as projectId, readBody, type AppEnv } from '../../lib/http.ts';
import { requireActor } from '../auth/routes.ts';
import type { LiveBoards } from '../boards/live.ts';
import { acceptInvite, listInvites, previewInvite, revokeInvite } from './invites.ts';
import { addPerson, listMembers, removeMember, updateMember } from './service.ts';

/** Mounted under /projects/:projectId. */
export function memberRoutes(db: Db, { webOrigin, live }: { webOrigin: string; live: LiveBoards }) {
  return new Hono<AppEnv>()
    .get('/members', async (c) => c.json(await listMembers(db, c.var.actor, projectId(c))))
    .post('/members', async (c) => {
      const input = await readBody(c, addPersonSchema);
      return c.json(await addPerson(db, c.var.actor, projectId(c), input, webOrigin), 201);
    })
    .patch('/members/:userId', async (c) => {
      const { role } = await readBody(c, updateMemberSchema);
      await updateMember(db, c.var.actor, projectId(c), idFrom(c.req.param('userId'), 'Person'), role);
      await live.recheck((connection) => connection.projectId === projectId(c));
      return c.body(null, 204);
    })
    .delete('/members/:userId', async (c) => {
      await removeMember(db, c.var.actor, projectId(c), idFrom(c.req.param('userId'), 'Person'));
      await live.recheck((connection) => connection.projectId === projectId(c));
      return c.body(null, 204);
    })
    .get('/invites', async (c) => c.json(await listInvites(db, c.var.actor, projectId(c))))
    .delete('/invites/:id', async (c) => {
      await revokeInvite(db, c.var.actor, projectId(c), idFrom(c.req.param('id'), 'Invitation'));
      return c.body(null, 204);
    });
}

/** For whoever holds an invitation link. Looking at it needs no account, because they may not have one yet. */
export function inviteRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/:secret', async (c) => c.json(await previewInvite(db, c.req.param('secret'))))
    .post('/:secret/accept', requireActor(db), async (c) =>
      c.json(await acceptInvite(db, c.var.actor, c.req.param('secret'))),
    );
}
