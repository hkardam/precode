import {
  documentTypeOf,
  type createDocumentSchema,
  type createFolderSchema,
  type DocumentDetail,
  type DocumentSummary,
  type DocumentTree,
  type DocumentVersion,
  type DocumentVersionDetail,
  type Folder,
  type renameFolderSchema,
  type saveDocumentSchema,
  type updateDocumentSchema,
} from '@cadence/contracts';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { documents, documentVersions, folders, users } from '../../db/schema.ts';
import { conflict, forbidden, notFound } from '../../lib/errors.ts';
import { projectOf } from '../projects/access.ts';
import { canWorkRole, documentPermissions, type Actor, type ProjectActor } from '../tasks/policy.ts';

const editorColumns = { id: users.id, name: users.name };

function toSummary(
  row: typeof documents.$inferSelect,
  updatedBy: { id: string; name: string },
  member: ProjectActor,
): DocumentSummary {
  const type = documentTypeOf(row.name);
  if (!type) throw new Error(`Document ${row.id} has no known type`);
  return {
    id: row.id,
    name: row.name,
    type,
    folderId: row.folderId,
    version: row.version,
    updatedAt: row.updatedAt.toISOString(),
    updatedBy,
    can: documentPermissions(row, member),
  };
}

const toFolder = ({ id, name, parentId }: typeof folders.$inferSelect): Folder => ({ id, name, parentId });

/** The project as someone who may change its documents. */
async function assertCanEdit(db: Db, actor: Actor, projectId: string): Promise<ProjectActor> {
  const { member } = await projectOf(db, actor, projectId);
  if (!canWorkRole(member.role)) throw forbidden('Guests can read documents, but not change them.');
  return member;
}

const isDocument = (projectId: string, id: string) => and(eq(documents.id, id), eq(documents.projectId, projectId));
const isFolder = (projectId: string, id: string) => and(eq(folders.id, id), eq(folders.projectId, projectId));

/** Held until the end of the change, so the folder can't be deleted while something is put in it. */
async function holdFolder(tx: Db, projectId: string, id: string | null | undefined): Promise<void> {
  if (!id) return;
  const [folder] = await tx.select({ id: folders.id }).from(folders).where(isFolder(projectId, id)).for('key share');
  if (!folder) throw notFound('Folder');
}

async function lockDocument(tx: Db, projectId: string, id: string) {
  const [row] = await tx.select().from(documents).where(isDocument(projectId, id)).for('update');
  if (!row) throw notFound('Document');
  return row;
}

/** The database keeps names unique in a folder, also when two requests arrive together. */
async function orNameTaken<T>(name: string, write: Promise<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    const { code } = ((error as Error).cause ?? error) as { code?: string };
    if (code === '23505') throw conflict('name_taken', `There is already something called “${name}” here.`);
    throw error;
  }
}

export async function listDocuments(db: Db, actor: Actor, projectId: string): Promise<DocumentTree> {
  const { member } = await projectOf(db, actor, projectId);
  const folderRows = await db
    .select()
    .from(folders)
    .where(eq(folders.projectId, projectId))
    .orderBy(asc(sql`lower(${folders.name})`));
  const rows = await db
    .select({ document: documents, updatedBy: editorColumns })
    .from(documents)
    .innerJoin(users, eq(users.id, documents.updatedById))
    .where(eq(documents.projectId, projectId))
    .orderBy(asc(sql`lower(${documents.name})`));
  return {
    folders: folderRows.map(toFolder),
    documents: rows.map(({ document, updatedBy }) => toSummary(document, updatedBy, member)),
    can: { edit: canWorkRole(member.role) },
  };
}

export async function getDocument(db: Db, actor: Actor, projectId: string, id: string): Promise<DocumentDetail> {
  const { member } = await projectOf(db, actor, projectId);
  const [found] = await db
    .select({ document: documents, updatedBy: editorColumns, content: documentVersions.content })
    .from(documents)
    .innerJoin(users, eq(users.id, documents.updatedById))
    .innerJoin(
      documentVersions,
      and(eq(documentVersions.documentId, documents.id), eq(documentVersions.version, documents.version)),
    )
    .where(isDocument(projectId, id));
  if (!found) throw notFound('Document');
  return { ...toSummary(found.document, found.updatedBy, member), content: found.content };
}

export function createDocument(
  db: Db,
  actor: Actor,
  projectId: string,
  { name, folderId, content }: z.output<typeof createDocumentSchema>,
): Promise<DocumentDetail> {
  return db.transaction(async (tx) => {
    await assertCanEdit(tx, actor, projectId);
    await holdFolder(tx, projectId, folderId);
    const by = { createdById: actor.id, updatedById: actor.id };
    const [row] = await orNameTaken(
      name,
      tx.insert(documents).values({ projectId, name, folderId, ...by }).returning(),
    );
    if (!row) throw new Error('The document was not created');
    await tx.insert(documentVersions).values({ documentId: row.id, version: row.version, content, savedById: actor.id });
    return getDocument(tx, actor, projectId, row.id);
  });
}

/** Renames or moves. That is not a new version, because the text stays the same. */
export function updateDocument(
  db: Db,
  actor: Actor,
  projectId: string,
  id: string,
  input: z.output<typeof updateDocumentSchema>,
): Promise<DocumentDetail> {
  return db.transaction(async (tx) => {
    await assertCanEdit(tx, actor, projectId);
    await holdFolder(tx, projectId, input.folderId);
    const row = await lockDocument(tx, projectId, id);
    if (Object.keys(input).length) {
      await orNameTaken(input.name ?? row.name, tx.update(documents).set(input).where(eq(documents.id, id)));
    }
    return getDocument(tx, actor, projectId, id);
  });
}

export function saveDocument(
  db: Db,
  actor: Actor,
  projectId: string,
  id: string,
  { version, content }: z.output<typeof saveDocumentSchema>,
): Promise<DocumentDetail> {
  return db.transaction(async (tx) => {
    await assertCanEdit(tx, actor, projectId);
    const row = await lockDocument(tx, projectId, id);
    if (row.version !== version) {
      throw conflict('stale_version', 'Someone saved this document since you opened it.');
    }
    const current = await getDocument(tx, actor, projectId, id);
    if (current.content === content) return current;

    const next = row.version + 1;
    await tx.insert(documentVersions).values({ documentId: id, version: next, content, savedById: actor.id });
    await tx
      .update(documents)
      .set({ version: next, updatedAt: new Date(), updatedById: actor.id })
      .where(eq(documents.id, id));
    return getDocument(tx, actor, projectId, id);
  });
}

export function deleteDocument(db: Db, actor: Actor, projectId: string, id: string): Promise<void> {
  return db.transaction(async (tx) => {
    const { member } = await projectOf(tx, actor, projectId);
    const row = await lockDocument(tx, projectId, id);
    if (!documentPermissions(row, member).delete) {
      throw forbidden('Only whoever created a document, or a maintainer, can delete it.');
    }
    await tx.delete(documents).where(eq(documents.id, id));
  });
}

/** Newest first. */
export async function listVersions(db: Db, actor: Actor, projectId: string, id: string): Promise<DocumentVersion[]> {
  await getDocument(db, actor, projectId, id);
  const rows = await db
    .select({ version: documentVersions.version, savedAt: documentVersions.createdAt, savedBy: editorColumns })
    .from(documentVersions)
    .innerJoin(users, eq(users.id, documentVersions.savedById))
    .where(eq(documentVersions.documentId, id))
    .orderBy(desc(documentVersions.version));
  return rows.map((row) => ({ ...row, savedAt: row.savedAt.toISOString() }));
}

export async function getVersion(
  db: Db,
  actor: Actor,
  projectId: string,
  id: string,
  version: number,
): Promise<DocumentVersionDetail> {
  await projectOf(db, actor, projectId);
  const [found] = await db
    .select({ saved: documentVersions, savedBy: editorColumns })
    .from(documentVersions)
    .innerJoin(documents, eq(documents.id, documentVersions.documentId))
    .innerJoin(users, eq(users.id, documentVersions.savedById))
    .where(and(isDocument(projectId, id), eq(documentVersions.version, version)));
  if (!found) throw notFound('Version');
  const { saved, savedBy } = found;
  return { version, savedAt: saved.createdAt.toISOString(), savedBy, content: saved.content };
}

export function createFolder(
  db: Db,
  actor: Actor,
  projectId: string,
  { name, parentId }: z.output<typeof createFolderSchema>,
): Promise<Folder> {
  return db.transaction(async (tx) => {
    await assertCanEdit(tx, actor, projectId);
    await holdFolder(tx, projectId, parentId);
    const [row] = await orNameTaken(name, tx.insert(folders).values({ projectId, name, parentId }).returning());
    if (!row) throw new Error('The folder was not created');
    return toFolder(row);
  });
}

export async function renameFolder(
  db: Db,
  actor: Actor,
  projectId: string,
  id: string,
  { name }: z.output<typeof renameFolderSchema>,
): Promise<Folder> {
  await assertCanEdit(db, actor, projectId);
  const [row] = await orNameTaken(name, db.update(folders).set({ name }).where(isFolder(projectId, id)).returning());
  if (!row) throw notFound('Folder');
  return toFolder(row);
}

/** Only empty folders, so nobody deletes documents they may not delete. */
export function deleteFolder(db: Db, actor: Actor, projectId: string, id: string): Promise<void> {
  return db.transaction(async (tx) => {
    await assertCanEdit(tx, actor, projectId);
    const [folder] = await tx.select().from(folders).where(isFolder(projectId, id)).for('update');
    if (!folder) throw notFound('Folder');
    const [document] = await tx
      .select({ id: documents.id })
      .from(documents)
      .where(eq(documents.folderId, id))
      .limit(1);
    const [child] = await tx.select({ id: folders.id }).from(folders).where(eq(folders.parentId, id)).limit(1);
    if (document || child) throw conflict('not_empty', `“${folder.name}” isn’t empty. Move or delete what is in it first.`);
    await tx.delete(folders).where(eq(folders.id, id));
  });
}
