import type { Board, BoardLinkPreview, BoardSharing, LinkAccess } from '@cadence/contracts';
import { and, asc, eq, inArray, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { boardGuests, boardInvites, boards, outbox, projectMembers, users } from '../../db/schema.ts';
import { AppError, conflict, forbidden, invalid, notFound } from '../../lib/errors.ts';
import type { Sealer } from '../../lib/seal.ts';
import { hashToken, newSecret } from '../auth/secrets.ts';
import { maySpeakUp } from '../integrations/bot.ts';
import { findMember } from '../projects/access.ts';
import { canManageRole, type Actor } from '../tasks/policy.ts';
import { getBoard } from './service.ts';

const purpose = 'board-link';

export interface SharingOptions {
  webOrigin: string;
  sealer: Sealer;
  hasSlackApp: boolean;
}

async function assertCanShare(db: Db, actor: Actor, id: string): Promise<void> {
  const { can } = await getBoard(db, actor, id);
  if (!can.share) throw forbidden('Only whoever created a whiteboard, or a maintainer, can change its link.');
}

/** The board and its project, for someone who may ask others to come. */
async function boardToInviteTo(db: Db, actor: Actor, id: string): Promise<Board & { project: { id: string } }> {
  const board = await getBoard(db, actor, id);
  if (!board.can.invite || !board.project) throw forbidden('Only people who work on the project can invite others.');
  return { ...board, project: board.project };
}

const canMessage = async (db: Db, projectId: string, { hasSlackApp }: SharingOptions) =>
  hasSlackApp && (await maySpeakUp(db, projectId));

export async function getSharing(db: Db, actor: Actor, id: string, options: SharingOptions): Promise<BoardSharing> {
  const { project, can } = await boardToInviteTo(db, actor, id);
  const people = await db
    .select({ id: users.id, name: users.name })
    .from(projectMembers)
    .innerJoin(users, eq(users.id, projectMembers.userId))
    .where(and(eq(projectMembers.projectId, project.id), ne(users.id, actor.id)))
    .orderBy(asc(users.name));
  const shared = { people, canMessage: await canMessage(db, project.id, options) };
  if (!can.share) return { ...shared, link: null, guests: [] };

  const [row] = await db
    .select({ access: boards.linkAccess, sealed: boards.linkSealed })
    .from(boards)
    .where(eq(boards.id, id));
  const link = row?.access && row.sealed ? { access: row.access, url: linkUrl(options, row.sealed) } : null;
  const guests = await db
    .select({ id: users.id, name: users.name, email: users.email })
    .from(boardGuests)
    .innerJoin(users, eq(users.id, boardGuests.userId))
    .innerJoin(boards, eq(boards.id, boardGuests.boardId))
    // Whoever has joined the project since is no longer a guest.
    .leftJoin(
      projectMembers,
      and(eq(projectMembers.projectId, boards.projectId), eq(projectMembers.userId, boardGuests.userId)),
    )
    .where(and(eq(boardGuests.boardId, id), isNull(boardGuests.removedAt), isNull(projectMembers.userId)))
    .orderBy(asc(users.name));
  const member = await findMember(db, project.id, actor.id);
  const seesAddresses = member !== undefined && canManageRole(member.role);
  return {
    ...shared,
    link,
    guests: guests.map((guest) => ({ ...guest, email: seesAddresses ? guest.email : null })),
  };
}

function linkUrl({ webOrigin, sealer }: SharingOptions, sealed: string): string | null {
  try {
    return `${webOrigin}/boards/join/${sealer.open(sealed, purpose)}`;
  } catch {
    return null;
  }
}

function newLink({ sealer }: SharingOptions) {
  const secret = newSecret();
  return { linkHash: hashToken(secret), linkSealed: sealer.seal(secret, purpose) };
}

/** Turning it on makes a new link. Turning it off ends the old one, for everyone who came by it. */
export async function updateLink(
  db: Db,
  actor: Actor,
  id: string,
  access: LinkAccess | null,
  options: SharingOptions,
): Promise<void> {
  await assertCanShare(db, actor, id);
  await db.transaction(async (tx) => {
    const board = await lockBoard(tx, id);
    if (board.linkAccess && access) {
      await tx.update(boards).set({ linkAccess: access }).where(eq(boards.id, id));
      return;
    }
    await tx.delete(boardGuests).where(eq(boardGuests.boardId, id));
    const link = access ? newLink(options) : { linkHash: null, linkSealed: null };
    await tx
      .update(boards)
      .set({ linkAccess: access, ...link })
      .where(eq(boards.id, id));
  });
}

/** The old link stops working, and whoever came by it needs the new one. */
export async function resetLink(db: Db, actor: Actor, id: string, options: SharingOptions): Promise<void> {
  await assertCanShare(db, actor, id);
  await db.transaction(async (tx) => {
    const board = await lockBoard(tx, id);
    if (!board.linkAccess) throw conflict('link_off', 'The link is turned off. Turn it on to get a new one.');
    await tx.delete(boardGuests).where(eq(boardGuests.boardId, id));
    await tx.update(boards).set(newLink(options)).where(eq(boards.id, id));
  });
}

async function lockBoard(tx: Db, id: string) {
  const [row] = await tx.select({ linkAccess: boards.linkAccess }).from(boards).where(eq(boards.id, id)).for('update');
  if (!row) throw notFound('Whiteboard');
  return row;
}

/** Keeps them out for as long as the link stays the same. */
export async function removeGuest(db: Db, actor: Actor, id: string, userId: string): Promise<void> {
  await assertCanShare(db, actor, id);
  const removed = await db
    .update(boardGuests)
    .set({ removedAt: new Date() })
    .where(and(eq(boardGuests.boardId, id), eq(boardGuests.userId, userId), isNull(boardGuests.removedAt)))
    .returning({ userId: boardGuests.userId });
  if (!removed.length) throw notFound('Person');
}

/** For someone who leaves a project: its links no longer let them in, whether or not they used one before. */
export async function blockFromLinks(tx: Db, projectId: string, userId: string): Promise<void> {
  const shared = await tx
    .select({ boardId: boards.id })
    .from(boards)
    .where(and(eq(boards.projectId, projectId), isNotNull(boards.linkAccess)))
    .for('update');
  if (!shared.length) return;
  const removedAt = new Date();
  await tx
    .insert(boardGuests)
    .values(shared.map(({ boardId }) => ({ boardId, userId, removedAt })))
    .onConflictDoUpdate({ target: [boardGuests.boardId, boardGuests.userId], set: { removedAt } });
}

const unusable = () =>
  new AppError(404, 'link_gone', 'This link no longer works. Ask whoever sent it for a new one.');

export async function previewLink(db: Db, secret: string): Promise<BoardLinkPreview> {
  const [found] = await db
    .select({ name: boards.name, access: boards.linkAccess })
    .from(boards)
    .where(eq(boards.linkHash, hashToken(secret)));
  if (!found?.access) throw unusable();
  return { name: found.name, access: found.access };
}

export function openLink(db: Db, actor: Actor, secret: string): Promise<{ boardId: string }> {
  return db.transaction(async (tx) => {
    // Held, so that a link that is being reset can't let someone in after its guests were cleared.
    const [board] = await tx
      .select({ id: boards.id, projectId: boards.projectId })
      .from(boards)
      .where(eq(boards.linkHash, hashToken(secret)))
      .for('update');
    if (!board) throw unusable();
    // People in the project already have access, and their role decides what they may do.
    if (await findMember(tx, board.projectId, actor.id)) return { boardId: board.id };
    const [guest] = await tx
      .insert(boardGuests)
      .values({ boardId: board.id, userId: actor.id })
      .onConflictDoUpdate({
        target: [boardGuests.boardId, boardGuests.userId],
        // Changes nothing, but makes the database return the row.
        set: { userId: sql`excluded.user_id` },
      })
      .returning({ removedAt: boardGuests.removedAt });
    if (guest?.removedAt) throw forbidden('You were removed from this whiteboard, so this link doesn’t work for you.');
    return { boardId: board.id };
  });
}

/** Queues a message to each of them, which only goes to people of the project. */
export async function invitePeople(
  db: Db,
  actor: Actor,
  id: string,
  userIds: string[],
  options: SharingOptions,
): Promise<void> {
  const { project } = await boardToInviteTo(db, actor, id);
  if (!(await canMessage(db, project.id, options))) {
    throw conflict('no_messages', 'Cadence can’t send Slack messages for this project. Copy the address instead.');
  }
  const wanted = [...new Set(userIds)].filter((userId) => userId !== actor.id);
  if (!wanted.length) throw invalid('Choose someone else to invite.');
  await db.transaction(async (tx) => {
    const members = await tx
      .select({ userId: projectMembers.userId })
      .from(projectMembers)
      .where(and(eq(projectMembers.projectId, project.id), inArray(projectMembers.userId, wanted)));
    if (members.length !== wanted.length) throw invalid('You can only invite people who are in the project.');
    const invites = await tx
      .insert(boardInvites)
      .values(wanted.map((userId) => ({ boardId: id, userId, invitedById: actor.id })))
      .returning({ id: boardInvites.id });
    await tx.insert(outbox).values(invites.map((invite) => ({ boardInviteId: invite.id })));
  });
}
