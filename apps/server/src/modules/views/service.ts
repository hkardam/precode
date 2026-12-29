import type { createViewSchema, SavedView, updateViewSchema } from '@cadence/contracts';
import { and, asc, eq, or } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { users, views } from '../../db/schema.ts';
import { forbidden, notFound } from '../../lib/errors.ts';
import { projectOf } from '../projects/access.ts';
import { canWorkRole, viewPermissions, type Actor, type ProjectActor } from '../tasks/policy.ts';

/** The views someone can see: their own and the shared ones. To them, no others exist. */
async function findViews(db: Db, member: ProjectActor, projectId: string, id?: string): Promise<SavedView[]> {
  const rows = await db
    .select({ view: views, owner: { id: users.id, name: users.name } })
    .from(views)
    .innerJoin(users, eq(users.id, views.ownerId))
    .where(
      and(
        eq(views.projectId, projectId),
        or(eq(views.ownerId, member.id), eq(views.isShared, true)),
        id ? eq(views.id, id) : undefined,
      ),
    )
    .orderBy(asc(views.createdAt));
  return rows.map(({ view, owner }) => ({
    id: view.id,
    name: view.name,
    isShared: view.isShared,
    owner,
    config: view.config,
    can: viewPermissions(view, member),
  }));
}

function assertMayShare(member: ProjectActor) {
  if (!canWorkRole(member.role)) throw forbidden('Guests can only save views for themselves.');
}

async function editableView(db: Db, actor: Actor, projectId: string, id: string) {
  const { member } = await projectOf(db, actor, projectId);
  const [view] = await findViews(db, member, projectId, id);
  if (!view) throw notFound('View');
  if (!view.can.edit) throw forbidden('Only its owner or a maintainer can change this view.');
  return { view, member };
}

export async function listViews(db: Db, actor: Actor, projectId: string): Promise<SavedView[]> {
  const { member } = await projectOf(db, actor, projectId);
  return findViews(db, member, projectId);
}

export async function createView(
  db: Db,
  actor: Actor,
  projectId: string,
  input: z.output<typeof createViewSchema>,
): Promise<SavedView> {
  const { member } = await projectOf(db, actor, projectId);
  if (input.isShared) assertMayShare(member);
  const [row] = await db.insert(views).values({ ...input, projectId, ownerId: actor.id }).returning({ id: views.id });
  const [view] = row ? await findViews(db, member, projectId, row.id) : [];
  if (!view) throw new Error('The view was not created');
  return view;
}

export async function updateView(
  db: Db,
  actor: Actor,
  projectId: string,
  id: string,
  input: z.output<typeof updateViewSchema>,
): Promise<SavedView> {
  const { view, member } = await editableView(db, actor, projectId, id);
  if (input.isShared && !view.isShared) assertMayShare(member);
  // It would disappear for whoever does this, and stay with its owner.
  if (input.isShared === false && view.owner.id !== actor.id) throw forbidden('Only its owner can make this view private.');
  if (Object.keys(input).length) await db.update(views).set(input).where(eq(views.id, id));
  return { ...view, ...input };
}

export async function deleteView(db: Db, actor: Actor, projectId: string, id: string): Promise<void> {
  await editableView(db, actor, projectId, id);
  await db.delete(views).where(eq(views.id, id));
}
