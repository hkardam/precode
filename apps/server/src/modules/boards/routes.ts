import { boardFileIdSchema, boardFileSchema, createBoardSchema, updateBoardSchema } from '@cadence/contracts';
import type { Server } from 'bun';
import { Hono, type Context } from 'hono';
import type { Db } from '../../db/client.ts';
import { AppError, invalid, notFound } from '../../lib/errors.ts';
import { idFrom, projectIdFrom, readBody, type AppEnv } from '../../lib/http.ts';
import { credentialsOf, identify } from '../auth/routes.ts';
import type { ConnectionData, LiveBoards } from './live.ts';
import {
  createBoard,
  deleteBoard,
  getBoard,
  getBoardFile,
  listBoards,
  listProjectBoards,
  renameBoard,
  saveBoardFile,
} from './service.ts';

type LiveEnv = AppEnv & { Bindings: { server?: Server<ConnectionData> } };

const boardId = (c: Context) => idFrom(c.req.param('id') ?? '', 'Whiteboard');

function fileId(c: Context): string {
  const id = boardFileIdSchema.safeParse(c.req.param('fileId'));
  if (!id.success) throw notFound('Picture');
  return id.data;
}

/** Mounted under /projects/:projectId. */
export function projectBoardRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/boards', async (c) => c.json(await listProjectBoards(db, c.var.actor, projectIdFrom(c))))
    .post('/boards', async (c) =>
      c.json(await createBoard(db, c.var.actor, projectIdFrom(c), await readBody(c, createBoardSchema)), 201),
    );
}

export function boardRoutes(db: Db, { webOrigin, live }: { webOrigin: string; live: LiveBoards }) {
  return new Hono<LiveEnv>()
    .get('/', async (c) => c.json(await listBoards(db, c.var.actor)))
    .get('/:id', async (c) => c.json(await getBoard(db, c.var.actor, boardId(c))))
    .patch('/:id', async (c) =>
      c.json(await renameBoard(db, c.var.actor, boardId(c), await readBody(c, updateBoardSchema))),
    )
    .delete('/:id', async (c) => {
      const id = boardId(c);
      await deleteBoard(db, c.var.actor, id);
      await live.recheck((connection) => connection.boardId === id);
      return c.body(null, 204);
    })
    // Pictures only leave as JSON: an SVG served from this address could act as whoever opens it.
    .get('/:id/files/:fileId', async (c) => c.json(await getBoardFile(db, c.var.actor, boardId(c), fileId(c))))
    .put('/:id/files/:fileId', async (c) => {
      const file = await readBody(c, boardFileSchema);
      await saveBoardFile(db, c.var.actor, boardId(c), fileId(c), file);
      live.fileAdded(boardId(c), fileId(c));
      return c.body(null, 204);
    })
    .get('/:id/live', async (c) => {
      // Browsers let any site open a WebSocket here with the cookie, and this is a GET, which app.ts lets through.
      if (c.req.header('origin') !== webOrigin) {
        throw new AppError(403, 'wrong_origin', 'This request came from another site.');
      }
      const id = boardId(c);
      const { actor } = c.var;
      const board = await getBoard(db, actor, id);
      const credentials = credentialsOf(c);
      const data: ConnectionData = {
        boardId: id,
        projectId: board.project.id,
        user: { id: actor.id, name: actor.name },
        credentials,
        async access() {
          try {
            return (await getBoard(db, await identify(db, credentials), id)).can;
          } catch (error) {
            if (error instanceof AppError) return null;
            throw error;
          }
        },
      };
      if (!c.env.server?.upgrade(c.req.raw, { data })) throw invalid('Open this address as a WebSocket.');
      // Bun has answered already and ignores this.
      return new Response(null);
    });
}
