import {
  createDocumentSchema,
  createFolderSchema,
  renameFolderSchema,
  saveDocumentSchema,
  updateDocumentSchema,
} from '@cadence/contracts';
import { Hono, type Context } from 'hono';
import type { Db } from '../../db/client.ts';
import { notFound } from '../../lib/errors.ts';
import { idFrom, projectIdFrom as projectId, readBody, type AppEnv } from '../../lib/http.ts';
import {
  createDocument,
  createFolder,
  deleteDocument,
  deleteFolder,
  getDocument,
  getVersion,
  listDocuments,
  listVersions,
  renameFolder,
  saveDocument,
  updateDocument,
} from './service.ts';

const documentId = (c: Context) => idFrom(c.req.param('id') ?? '', 'Document');
const folderId = (c: Context) => idFrom(c.req.param('id') ?? '', 'Folder');

function versionFrom(value: string): number {
  if (!/^[1-9]\d{0,8}$/.test(value)) throw notFound('Version');
  return Number(value);
}

/**
 * Mounted under /projects/:projectId. Documents only ever leave as JSON: an HTML file served from this address
 * could act as whoever opens it.
 */
export function documentRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/documents', async (c) => c.json(await listDocuments(db, c.var.actor, projectId(c))))
    .post('/documents', async (c) =>
      c.json(await createDocument(db, c.var.actor, projectId(c), await readBody(c, createDocumentSchema)), 201),
    )
    .get('/documents/:id', async (c) => c.json(await getDocument(db, c.var.actor, projectId(c), documentId(c))))
    .patch('/documents/:id', async (c) => {
      const input = await readBody(c, updateDocumentSchema);
      return c.json(await updateDocument(db, c.var.actor, projectId(c), documentId(c), input));
    })
    .put('/documents/:id/content', async (c) => {
      const input = await readBody(c, saveDocumentSchema);
      return c.json(await saveDocument(db, c.var.actor, projectId(c), documentId(c), input));
    })
    .delete('/documents/:id', async (c) => {
      await deleteDocument(db, c.var.actor, projectId(c), documentId(c));
      return c.body(null, 204);
    })
    .get('/documents/:id/versions', async (c) =>
      c.json(await listVersions(db, c.var.actor, projectId(c), documentId(c))),
    )
    .get('/documents/:id/versions/:version', async (c) =>
      c.json(
        await getVersion(db, c.var.actor, projectId(c), documentId(c), versionFrom(c.req.param('version'))),
      ),
    )
    .post('/folders', async (c) =>
      c.json(await createFolder(db, c.var.actor, projectId(c), await readBody(c, createFolderSchema)), 201),
    )
    .patch('/folders/:id', async (c) =>
      c.json(await renameFolder(db, c.var.actor, projectId(c), folderId(c), await readBody(c, renameFolderSchema))),
    )
    .delete('/folders/:id', async (c) => {
      await deleteFolder(db, c.var.actor, projectId(c), folderId(c));
      return c.body(null, 204);
    });
}
