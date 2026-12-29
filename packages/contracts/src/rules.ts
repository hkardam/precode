import { z } from 'zod';
import { userRefSchema } from './models.ts';
import { sameRepo } from './repos.ts';

/** A rule always applies. A skill is a guide for one kind of work, read when that work comes up. */
export const ruleKindSchema = z.enum(['rule', 'skill']);
export type RuleKind = z.infer<typeof ruleKindSchema>;

export const maxRuleBytes = 100 * 1024;

/** Where the file belongs in a repository, below its folder for rules and skills. */
export const ruleFileName = ({ kind, name }: { kind: RuleKind; name: string }) =>
  kind === 'skill' ? `${name}/SKILL.md` : `${name}.md`;

const frontMatter = /^---[ \t]*\r?\n(?:([\s\S]*?)\r?\n)?---[ \t]*(?:\r?\n|$)/;
/** A setting with the lines that belong to it: indented ones, and list items, which don't have to be. */
const settingLines = (key: string) => new RegExp(`^${key}:[ \\t]*(.*(?:\\r?\\n(?:[ \\t]+.*|-[ \\t].*))*)(?:\\r?\\n|$)`, 'm');

const settingOf = (content: string, key: string) =>
  settingLines(key).exec(frontMatter.exec(content)?.[1] ?? '')?.[1] ?? '';

function unquote(text: string): string {
  const quoted = /^(["'])(.*)\1$/.exec(text);
  if (!quoted) return text;
  return quoted[1] === '"' ? quoted[2]!.replace(/\\(["\\])/g, '$1') : quoted[2]!.replaceAll("''", "'");
}

/** The description in a file's front matter, on one line. Empty when there is none. */
export const ruleDescription = (content: string): string =>
  unquote(
    settingOf(content, 'description')
      .replace(/^[>|][+-]?[ \t]*(?=\r?\n)/, '')
      .replace(/\s+/g, ' ')
      .trim(),
  );

/**
 * The scope of a file: patterns of the paths it is for, such as `server/**`. Empty when it is for everything.
 * Read from `paths` in the front matter, as a YAML list or on one line with commas.
 */
export function rulePaths(content: string): string[] {
  const value = settingOf(content, 'paths').trim();
  const items = /^-[ \t]/.test(value)
    ? value.split(/\r?\n/).flatMap((line) => /^\s*-[ \t]+(.*)$/.exec(line)?.[1] ?? [])
    : // Commas in quotes or braces belong to the pattern.
      (value.replace(/^\[([\s\S]*)\]$/, '$1').match(/(?:"(?:\\.|[^"\\])*"|'[^']*'|\{[^}]*\}|[^,])+/g) ?? []);
  return items.map((item) => unquote(item.trim())).filter(Boolean);
}

/** The same text with another scope in its front matter. Everything else in it stays as it is. */
export function withRulePaths(content: string, paths: readonly string[]): string {
  const newLine = /\r?\n/.exec(content)?.[0] ?? '\n';
  const found = frontMatter.exec(content);
  const others = (found?.[1] ?? '').replace(settingLines('paths'), '').trimEnd();
  // JSON strings are valid YAML. Without quotes, a pattern that starts with * would not be.
  const list = paths.length ? ['paths:', ...paths.map((path) => `  - ${JSON.stringify(path)}`)] : [];
  const settings = [...(others ? [others] : []), ...list];
  const body = content.slice(found?.[0].length ?? 0);
  if (settings.length) return ['---', ...settings, '---', found ? body : `${newLine}${body}`].join(newLine);
  return found ? body.replace(/^\r?\n/, '') : body;
}

/** Whether a file is for a repo. Without repos of its own, it is for all of them. */
export const isForRepo = ({ repos }: { repos: readonly string[] }, repo: string) =>
  repos.length === 0 || repos.some((name) => sameRepo(name, repo));

/** Repos a file still names although its project no longer has them. They keep it from applying everywhere. */
export const missingRepos = ({ repos }: { repos: readonly string[] }, projectRepos: readonly string[]) =>
  repos.filter((repo) => !projectRepos.some((name) => sameRepo(name, repo)));

const ruleName = z
  .string()
  .trim()
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use small letters, digits and single dashes, such as code-style');

const content = z
  .string()
  .refine((text) => !text.includes('\0'), 'This is not text')
  .refine((text) => new TextEncoder().encode(text).length <= maxRuleBytes, 'A rule or skill can be up to 100 KB');

const version = z.number().int().positive();
/** Names of the project's repos. Empty is all of them. */
const repos = z.array(z.string().trim().min(1).max(120)).max(50);

export const createRuleSchema = z.object({ kind: ruleKindSchema, name: ruleName, content: content.default(''), repos: repos.default([]) });
export type CreateRuleInput = z.input<typeof createRuleSchema>;

/** Names the version that was edited, so nobody overwrites text they never saw. */
export const saveRuleSchema = z.object({
  version,
  content,
  /** Left out, they stay as they are. */
  repos: repos.optional(),
});
export type SaveRuleInput = z.input<typeof saveRuleSchema>;

export const ruleSummarySchema = z.object({
  id: z.uuid(),
  kind: ruleKindSchema,
  name: z.string(),
  description: z.string(),
  /** Its scope: the repos, and the files in them. Empty is all. The paths are part of the content, the repos are not. */
  repos: z.array(z.string()),
  paths: z.array(z.string()),
  version,
  updatedAt: z.iso.datetime(),
  updatedBy: userRefSchema,
});
export type RuleSummary = z.infer<typeof ruleSummarySchema>;

export const ruleDetailSchema = ruleSummarySchema.extend({ content: z.string(), can: z.object({ edit: z.boolean() }) });
export type RuleDetail = z.infer<typeof ruleDetailSchema>;

/** Every rule and skill of a project, by name. */
export const ruleSetSchema = z.object({
  files: z.array(ruleSummarySchema),
  can: z.object({ edit: z.boolean() }),
});
export type RuleSet = z.infer<typeof ruleSetSchema>;

// Templates

export const createRuleTemplateSchema = z.object({
  /** The project whose rules and skills are copied. */
  projectId: z.uuid(),
  name: z.string().trim().min(1).max(80).refine((text) => !text.includes('\0'), 'This is not text'),
  description: z.string().trim().max(300).refine((text) => !text.includes('\0'), 'This is not text').default(''),
});
export type CreateRuleTemplateInput = z.input<typeof createRuleTemplateSchema>;

export const applyRuleTemplateSchema = z.object({
  templateId: z.string().min(1).max(64),
  /** The repos its files are for. Templates have none, because repos differ per project. Files left out are for all. */
  repos: z.array(z.object({ kind: ruleKindSchema, name: z.string().max(64), repos })).max(500).default([]),
});
export type ApplyRuleTemplateInput = z.input<typeof applyRuleTemplateSchema>;

const ruleFileRef = z.object({ kind: ruleKindSchema, name: z.string() });

export const ruleTemplateSchema = z.object({
  /** A uuid, or a fixed name for the ones that come with Cadence. */
  id: z.string(),
  name: z.string(),
  description: z.string(),
  isBuiltIn: z.boolean(),
  files: z.array(ruleFileRef),
});
export type RuleTemplate = z.infer<typeof ruleTemplateSchema>;

/** Files the project already has are never replaced. */
export const applyRuleTemplateResultSchema = z.object({
  added: z.array(ruleFileRef),
  skipped: z.array(ruleFileRef),
});
export type ApplyRuleTemplateResult = z.infer<typeof applyRuleTemplateResultSchema>;
