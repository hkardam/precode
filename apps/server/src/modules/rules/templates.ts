import type {
  ApplyRuleTemplateResult,
  applyRuleTemplateSchema,
  createRuleTemplateSchema,
  RuleTemplate,
} from '@cadence/contracts';
import { and, asc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { rules, ruleTemplates, type RuleFile } from '../../db/schema.ts';
import { invalid, notFound, orNameTaken } from '../../lib/errors.ts';
import { assertMaintains, projectOf } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';
import { builtInTemplates } from './built-in.ts';
import { checkedRepos } from './service.ts';

const withoutContent = ({ kind, name }: Pick<RuleFile, 'kind' | 'name'>) => ({ kind, name });

const toTemplate = (
  { id, name, description, files }: { id: string; name: string; description: string; files: RuleFile[] },
  isBuiltIn: boolean,
): RuleTemplate => ({ id, name, description, isBuiltIn, files: files.map(withoutContent) });

const isOwn = (actor: Actor, id: string) => and(eq(ruleTemplates.id, id), eq(ruleTemplates.ownerId, actor.id));

/** The ones that come with Cadence, then the person's own. */
export async function listTemplates(db: Db, actor: Actor): Promise<RuleTemplate[]> {
  const own = await db
    .select()
    .from(ruleTemplates)
    .where(eq(ruleTemplates.ownerId, actor.id))
    .orderBy(asc(sql`lower(${ruleTemplates.name})`));
  return [...builtInTemplates.map((row) => toTemplate(row, true)), ...own.map((row) => toTemplate(row, false))];
}

/** Whoever can read a project's rules can keep a copy of them. The repos stay behind, because other projects have others. */
export async function createTemplate(
  db: Db,
  actor: Actor,
  { projectId, name, description }: z.output<typeof createRuleTemplateSchema>,
): Promise<RuleTemplate> {
  await projectOf(db, actor, projectId);
  const files = await db
    .select({ kind: rules.kind, name: rules.name, content: rules.content })
    .from(rules)
    .where(eq(rules.projectId, projectId))
    .orderBy(asc(rules.kind), asc(rules.name));
  if (!files.length) throw invalid('Add a rule or a skill before saving a template.');
  const [row] = await orNameTaken(
    name,
    db.insert(ruleTemplates).values({ ownerId: actor.id, name, description, files }).returning(),
  );
  if (!row) throw new Error('The template was not created');
  return toTemplate(row, false);
}

export async function deleteTemplate(db: Db, actor: Actor, id: string): Promise<void> {
  const [gone] = await db.delete(ruleTemplates).where(isOwn(actor, id)).returning({ id: ruleTemplates.id });
  if (!gone) throw notFound('Template');
}

async function filesOf(db: Db, actor: Actor, id: string): Promise<RuleFile[]> {
  const builtIn = builtInTemplates.find((template) => template.id === id);
  if (builtIn) return builtIn.files;
  if (!z.uuid().safeParse(id).success) throw notFound('Template');
  const [own] = await db.select({ files: ruleTemplates.files }).from(ruleTemplates).where(isOwn(actor, id));
  if (!own) throw notFound('Template');
  return own.files;
}

/** Copies the files, so changing them later leaves the template and other projects alone. */
export async function applyTemplate(
  db: Db,
  actor: Actor,
  projectId: string,
  { templateId, repos }: z.output<typeof applyRuleTemplateSchema>,
): Promise<ApplyRuleTemplateResult> {
  await assertMaintains(db, actor, projectId, 'change the coding rules');
  const files = await filesOf(db, actor, templateId);
  await checkedRepos(db, actor, projectId, repos.flatMap((file) => file.repos));
  const reposOf = ({ kind, name }: RuleFile) => [
    ...new Set(repos.find((file) => file.kind === kind && file.name === name)?.repos),
  ];
  const added = await db
    .insert(rules)
    .values(
      files.map((file) => ({
        projectId,
        kind: file.kind,
        name: file.name,
        content: file.content,
        repos: reposOf(file),
        updatedById: actor.id,
      })),
    )
    .onConflictDoNothing()
    .returning({ kind: rules.kind, name: rules.name });
  const wasAdded = (file: RuleFile) => added.some(({ kind, name }) => kind === file.kind && name === file.name);
  return { added, skipped: files.filter((file) => !wasAdded(file)).map(withoutContent) };
}
