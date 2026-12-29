import {
  defaultTagColor,
  nextTagColor,
  type addTagSchema,
  type removeTagSchema,
  type Tag,
  type updateTagSchema,
} from '@cadence/contracts';
import { and, arrayContains, eq, sql } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { projects, tasks, views } from '../../db/schema.ts';
import { conflict, notFound } from '../../lib/errors.ts';
import type { Actor } from '../tasks/policy.ts';
import { assertMaintains } from './access.ts';

/** Runs one change to a project's tags with the project locked, so two maintainers can't undo each other's. */
function changeTags(
  db: Db,
  actor: Actor,
  projectId: string,
  change: (tx: Db, tags: Tag[]) => Promise<Tag[]>,
): Promise<void> {
  return db.transaction(async (tx) => {
    await assertMaintains(tx, actor, projectId, 'change the tags');
    const [project] = await tx.select({ tags: projects.tags }).from(projects).where(eq(projects.id, projectId)).for('update');
    if (!project) throw notFound('Project');
    const tags = await change(tx, project.tags);
    await tx.update(projects).set({ tags: sortTags(tags) }).where(eq(projects.id, projectId));
  });
}

export const sortTags = (tags: Tag[]) =>
  tags.toSorted((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));

/** "Bug" and "bug" would only be mixed up. */
export const isSameTag = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Tasks only store names. */
export const withColors = (names: string[], tags: Tag[]): Tag[] =>
  names.map((name) => tags.find((tag) => tag.name === name) ?? { name, color: defaultTagColor });

function assertFree(tags: Tag[], name: string) {
  const taken = tags.find((tag) => isSameTag(tag.name, name));
  if (taken) throw conflict('name_taken', `There is already a tag “${taken.name}”.`);
}

function findTag(tags: Tag[], name: string): Tag {
  const tag = tags.find((candidate) => candidate.name === name);
  if (!tag) throw notFound('Tag');
  return tag;
}

const isTagged = (projectId: string, name: string) =>
  and(eq(tasks.projectId, projectId), arrayContains(tasks.tags, [name]));

/** Keeps saved views working. They name tags as tasks do. */
async function changeInViews(tx: Db, projectId: string, name: string, newName: string | null) {
  const saved = await tx.select().from(views).where(eq(views.projectId, projectId)).for('update');
  for (const { id, config } of saved.filter((view) => view.config.tags.includes(name))) {
    const tags = config.tags.flatMap((tag) => (tag === name ? (newName ?? []) : tag));
    await tx.update(views).set({ config: { ...config, tags } }).where(eq(views.id, id));
  }
}

export function addTag(db: Db, actor: Actor, projectId: string, { name, color }: z.output<typeof addTagSchema>) {
  return changeTags(db, actor, projectId, async (_tx, tags) => {
    assertFree(tags, name);
    return [...tags, { name, color: color ?? nextTagColor(tags.length) }];
  });
}

export function updateTag(
  db: Db,
  actor: Actor,
  projectId: string,
  { name, newName = name, color }: z.output<typeof updateTagSchema>,
) {
  return changeTags(db, actor, projectId, async (tx, tags) => {
    const tag = findTag(tags, name);
    const others = tags.filter((other) => other !== tag);
    if (newName !== name) {
      assertFree(others, newName);
      await tx
        .update(tasks)
        .set({ tags: sql`array_replace(${tasks.tags}, ${name}, ${newName})` })
        .where(isTagged(projectId, name));
      await changeInViews(tx, projectId, name, newName);
    }
    return [...others, { name: newName, color: color ?? tag.color }];
  });
}

export function removeTag(db: Db, actor: Actor, projectId: string, { name }: z.output<typeof removeTagSchema>) {
  return changeTags(db, actor, projectId, async (tx, tags) => {
    const tag = findTag(tags, name);
    await tx
      .update(tasks)
      .set({ tags: sql`array_remove(${tasks.tags}, ${name})` })
      .where(isTagged(projectId, name));
    await changeInViews(tx, projectId, name, null);
    return tags.filter((other) => other !== tag);
  });
}
