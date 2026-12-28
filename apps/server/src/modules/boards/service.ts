import {
  maxBoardFilesBytes,
  type Board,
  type BoardFile,
  type createBoardSchema,
  type ProjectBoards,
  type updateBoardSchema,
} from '@cadence/contracts';
import { and, desc, eq, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { boardFiles, boardGuests, boards, projectMembers, projects, users } from '../../db/schema.ts';
import { conflict, forbidden, notFound } from '../../lib/errors.ts';
import { projectOf } from '../projects/access.ts';
import { boardPermissions, canWorkRole, type Actor } from '../tasks/policy.ts';

/** Only boards of the actor's projects, and those they opened with a link that still works. */
async function findBoards(db: Db, actor: Actor, where?: SQL): Promise<Board[]> {
  const rows = await db
    .select({
      id: boards.id,
      name: boards.name,
      updatedAt: boards.updatedAt,
      linkAccess: boards.linkAccess,
      project: { id: projects.id, name: projects.name },
      createdBy: { id: users.id, name: users.name },
      role: projectMembers.role,
    })
    .from(boards)
    .innerJoin(projects, eq(projects.id, boards.projectId))
    .innerJoin(users, eq(users.id, boards.createdById))
    .leftJoin(projectMembers, and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, actor.id)))
    .leftJoin(
      boardGuests,
      and(eq(boardGuests.boardId, boards.id), eq(boardGuests.userId, actor.id), isNull(boardGuests.removedAt)),
    )
    .where(
      and(
        or(isNotNull(projectMembers.role), and(isNotNull(boardGuests.userId), isNotNull(boards.linkAccess))),
        where,
      ),
    )
    .orderBy(desc(boards.updatedAt), boards.id);
  return rows.map(({ role, updatedAt, linkAccess, project, ...row }) => ({
    ...row,
    project: role ? project : null,
    updatedAt: updatedAt.toISOString(),
    can: boardPermissions({ createdById: row.createdBy.id, linkAccess }, actor, role),
  }));
}

export const listBoards = (db: Db, actor: Actor) => findBoards(db, actor);

export async function listProjectBoards(db: Db, actor: Actor, projectId: string): Promise<ProjectBoards> {
  const { member } = await projectOf(db, actor, projectId);
  return {
    boards: await findBoards(db, actor, eq(boards.projectId, projectId)),
    can: { create: canWorkRole(member.role) },
  };
}

export async function getBoard(db: Db, actor: Actor, id: string): Promise<Board> {
  const [board] = await findBoards(db, actor, eq(boards.id, id));
  if (!board) throw notFound('Whiteboard');
  return board;
}

export async function createBoard(
  db: Db,
  actor: Actor,
  projectId: string,
  { name }: z.output<typeof createBoardSchema>,
): Promise<Board> {
  const { member } = await projectOf(db, actor, projectId);
  if (!canWorkRole(member.role)) throw forbidden('Guests can look at whiteboards, but not create them.');
  const [row] = await db.insert(boards).values({ projectId, name, createdById: actor.id }).returning({ id: boards.id });
  if (!row) throw new Error('The whiteboard was not created');
  return getBoard(db, actor, row.id);
}

export async function renameBoard(
  db: Db,
  actor: Actor,
  id: string,
  { name }: z.output<typeof updateBoardSchema>,
): Promise<Board> {
  const board = await getBoard(db, actor, id);
  if (!board.can.rename) throw forbidden('Guests can look at whiteboards, but not rename them.');
  await db.update(boards).set({ name }).where(eq(boards.id, id));
  return getBoard(db, actor, id);
}

export async function deleteBoard(db: Db, actor: Actor, id: string): Promise<void> {
  const board = await getBoard(db, actor, id);
  if (!board.can.delete) throw forbidden('Only whoever created a whiteboard, or a maintainer, can delete it.');
  await db.delete(boards).where(eq(boards.id, id));
}

export async function getBoardFile(db: Db, actor: Actor, id: string, fileId: string): Promise<BoardFile> {
  await getBoard(db, actor, id);
  const [file] = await db
    .select({ mimeType: boardFiles.mimeType, dataURL: boardFiles.dataUrl })
    .from(boardFiles)
    .where(and(eq(boardFiles.boardId, id), eq(boardFiles.fileId, fileId)));
  if (!file) throw notFound('Picture');
  return file;
}

export async function saveBoardFile(
  db: Db,
  actor: Actor,
  id: string,
  fileId: string,
  { mimeType, dataURL }: BoardFile,
): Promise<void> {
  const board = await getBoard(db, actor, id);
  if (!board.can.draw) throw forbidden('You can look at this whiteboard, but not draw on it.');
  await db.transaction(async (tx) => {
    // One at a time, so that pictures added together can't pass the limit.
    const [held] = await tx.select({ id: boards.id }).from(boards).where(eq(boards.id, id)).for('update');
    if (!held) throw notFound('Whiteboard');
    const [used] = await tx
      .select({ bytes: sql<string>`coalesce(sum(length(${boardFiles.dataUrl})), 0)` })
      .from(boardFiles)
      .where(eq(boardFiles.boardId, id));
    if (((Number(used?.bytes) + dataURL.length) * 3) / 4 > maxBoardFilesBytes) {
      throw conflict('board_full', 'This whiteboard has reached its limit of 50 MB of pictures.');
    }
    await tx.insert(boardFiles).values({ boardId: id, fileId, mimeType, dataUrl: dataURL }).onConflictDoNothing();
  });
}
