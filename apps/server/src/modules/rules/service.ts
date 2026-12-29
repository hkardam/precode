import {
  ruleDescription,
  rulePaths,
  type createRuleSchema,
  type RuleDetail,
  type RuleSet,
  type RuleSummary,
  type saveRuleSchema,
} from '@cadence/contracts';
import { and, asc, eq } from 'drizzle-orm';
import type { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { rules, users } from '../../db/schema.ts';
import { conflict, invalid, notFound, orNameTaken } from '../../lib/errors.ts';
import { assertMaintains, projectOf } from '../projects/access.ts';
import { canManageRole, type Actor } from '../tasks/policy.ts';

// Nothing follows these yet. They are only stored, like the project's prompts.

const isRule = (projectId: string, id: string) => and(eq(rules.id, id), eq(rules.projectId, projectId));

const toSummary = (row: typeof rules.$inferSelect, updatedBy: { id: string; name: string }): RuleSummary => ({
  id: row.id,
  kind: row.kind,
  name: row.name,
  description: ruleDescription(row.content),
  repos: row.repos,
  paths: rulePaths(row.content),
  version: row.version,
  updatedAt: row.updatedAt.toISOString(),
  updatedBy,
});

/** Refuses repos the project doesn't have, unless the file already named them. */
export async function checkedRepos(
  db: Db,
  actor: Actor,
  projectId: string,
  repos: readonly string[],
  before: readonly string[] = [],
): Promise<string[]> {
  const { project } = await projectOf(db, actor, projectId);
  const unknown = repos.filter((repo) => !project.repos.includes(repo) && !before.includes(repo));
  if (unknown.length) throw invalid(`${unknown.join(', ')} is not a repo of ${project.name}.`);
  return [...new Set(repos)];
}

const withEditor = (db: Db) =>
  db
    .select({ rule: rules, updatedBy: { id: users.id, name: users.name } })
    .from(rules)
    .innerJoin(users, eq(users.id, rules.updatedById));

export async function listRules(db: Db, actor: Actor, projectId: string): Promise<RuleSet> {
  const { member } = await projectOf(db, actor, projectId);
  const rows = await withEditor(db).where(eq(rules.projectId, projectId)).orderBy(asc(rules.kind), asc(rules.name));
  return {
    files: rows.map(({ rule, updatedBy }) => toSummary(rule, updatedBy)),
    can: { edit: canManageRole(member.role) },
  };
}

export async function getRule(db: Db, actor: Actor, projectId: string, id: string): Promise<RuleDetail> {
  const { member } = await projectOf(db, actor, projectId);
  const [found] = await withEditor(db).where(isRule(projectId, id));
  if (!found) throw notFound('Rule');
  return {
    ...toSummary(found.rule, found.updatedBy),
    content: found.rule.content,
    can: { edit: canManageRole(member.role) },
  };
}

export async function createRule(
  db: Db,
  actor: Actor,
  projectId: string,
  input: z.output<typeof createRuleSchema>,
): Promise<RuleDetail> {
  await assertMaintains(db, actor, projectId, 'change the coding rules');
  const repos = await checkedRepos(db, actor, projectId, input.repos);
  const [row] = await orNameTaken(
    input.name,
    db.insert(rules).values({ projectId, ...input, repos, updatedById: actor.id }).returning({ id: rules.id }),
  );
  if (!row) throw new Error('The rule was not created');
  return getRule(db, actor, projectId, row.id);
}

export async function saveRule(
  db: Db,
  actor: Actor,
  projectId: string,
  id: string,
  { version, content, repos }: z.output<typeof saveRuleSchema>,
): Promise<RuleDetail> {
  await assertMaintains(db, actor, projectId, 'change the coding rules');
  const before = await getRule(db, actor, projectId, id);
  const stale = ({ updatedBy }: RuleDetail) => conflict('stale_version', `${updatedBy.name} saved this since you opened it.`);
  if (before.version !== version) throw stale(before);
  const nextRepos = repos && (await checkedRepos(db, actor, projectId, repos, before.repos));
  // Checks the version again, for someone who saves at the same moment.
  const [saved] = await db
    .update(rules)
    .set({ content, ...(nextRepos && { repos: nextRepos }), version: version + 1, updatedAt: new Date(), updatedById: actor.id })
    .where(and(isRule(projectId, id), eq(rules.version, version)))
    .returning({ id: rules.id });
  const current = await getRule(db, actor, projectId, id);
  if (!saved) throw stale(current);
  return current;
}

export async function deleteRule(db: Db, actor: Actor, projectId: string, id: string): Promise<void> {
  await assertMaintains(db, actor, projectId, 'change the coding rules');
  const [gone] = await db.delete(rules).where(isRule(projectId, id)).returning({ id: rules.id });
  if (!gone) throw notFound('Rule');
}
