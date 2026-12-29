import { afterAll, afterEach, beforeAll, describe, expect, test } from 'bun:test';
import { createRuleSchema, ruleDescription } from '@cadence/contracts';
import { sql } from 'drizzle-orm';
import { builtInTemplates } from '../src/modules/rules/built-in.ts';
import { failure, startTestApp } from './harness.ts';

type App = Awaited<ReturnType<typeof startTestApp>>;
type Person = Awaited<ReturnType<App['addUser']>>;
let t: App;
let neha: Person;
let aarav: Person;
let sam: Person;
let outsider: Person;

beforeAll(async () => {
  t = await startTestApp('rules');
  [neha, aarav, sam, outsider] = [
    await t.addUser('Neha'),
    await t.addUser('Aarav'),
    await t.addUser('Sam'),
    await t.addUser('Olga'),
  ];
});
afterEach(async () => {
  expect(t.errors.splice(0)).toEqual([]);
  await t.db.execute(sql`truncate projects, rule_templates cascade`);
});
afterAll(() => t.stop());

const team = async () => (await t.addProject({ maintainer: neha, developer: aarav, guest: sam })).id;
const statusOf = async (call: Promise<unknown>) => (await failure(call)).status;
const codeOf = async (call: Promise<unknown>) => (await failure(call)).code;

describe('coding rules', () => {
  test('are created, saved, listed and deleted', async () => {
    const id = await team();
    const text = '---\nname: release\ndescription: Ships a release.\n---\n\nSteps\n';
    const skill = await neha.api.createRule(id, { kind: 'skill', name: 'release', content: text });
    expect(skill).toMatchObject({ version: 1, content: text, description: 'Ships a release.', can: { edit: true } });
    await neha.api.createRule(id, { kind: 'rule', name: 'style' });

    const saved = await neha.api.saveRule(id, skill.id, { version: 1, content: 'Two' });
    expect(saved).toMatchObject({ version: 2, content: 'Two', description: '' });
    expect((await neha.api.rules(id)).files.map(({ name }) => name)).toEqual(['style', 'release']);

    await neha.api.deleteRule(id, skill.id);
    expect(await statusOf(neha.api.rule(id, skill.id))).toBe(404);
    expect(await statusOf(neha.api.saveRule(id, skill.id, { version: 2, content: 'x' }))).toBe(404);
  });

  test('the scope comes from the text, and templates keep it', async () => {
    const id = await team();
    const content = '---\npaths:\n  - "server/**"\n---\n\nText';
    const rule = await neha.api.createRule(id, { kind: 'rule', name: 'a', content });
    expect(rule.paths).toEqual(['server/**']);
    const { id: templateId } = await neha.api.createRuleTemplate({ projectId: id, name: 'Scoped' });
    expect((await neha.api.saveRule(id, rule.id, { version: 1, content: 'Text' })).paths).toEqual([]);

    const other = (await t.addProject({ maintainer: neha })).id;
    await neha.api.applyRuleTemplate(other, { templateId });
    expect((await neha.api.rules(other)).files).toMatchObject([{ name: 'a', paths: ['server/**'] }]);
  });

  test('repos come from the project, and removed ones stay on the rule', async () => {
    const id = await team();
    const rule = await neha.api.createRule(id, { kind: 'rule', name: 'a', repos: ['delivery-api', 'delivery-api'] });
    expect(rule.repos).toEqual(['delivery-api']);
    expect(await statusOf(neha.api.createRule(id, { kind: 'rule', name: 'b', repos: ['other'] }))).toBe(400);
    expect(await statusOf(neha.api.saveRule(id, rule.id, { version: 1, content: '', repos: ['other'] }))).toBe(400);

    await neha.api.updateProject(id, { repos: ['delivery-web'] });
    expect((await neha.api.rules(id)).files).toMatchObject([{ repos: ['delivery-api'] }]);
    expect((await neha.api.saveRule(id, rule.id, { version: 1, content: 'Text' })).repos).toEqual(['delivery-api']);
    const both = { version: 2, content: 'Text', repos: ['delivery-api', 'delivery-web'] };
    expect(await neha.api.saveRule(id, rule.id, both)).toMatchObject({ version: 3, repos: both.repos });
    expect(await codeOf(neha.api.saveRule(id, rule.id, { ...both, repos: [] }))).toBe('stale_version');
    expect((await neha.api.saveRule(id, rule.id, { version: 3, content: 'Text', repos: [] })).repos).toEqual([]);
    expect(await statusOf(neha.api.saveRule(id, rule.id, { version: 4, content: '', repos: ['delivery-api'] }))).toBe(400);
  });

  test('templates leave repos behind, and using one sets them per file', async () => {
    const id = await team();
    await neha.api.createRule(id, { kind: 'rule', name: 'a', repos: ['delivery-api'] });
    await neha.api.createRule(id, { kind: 'skill', name: 'a', repos: ['delivery-api'] });
    const { id: templateId } = await neha.api.createRuleTemplate({ projectId: id, name: 'T' });

    const other = (await t.addProject({ maintainer: neha }, { repos: ['web'] })).id;
    const using = (repo: string) => ({ templateId, repos: [{ kind: 'rule' as const, name: 'a', repos: [repo] }] });
    expect(await statusOf(neha.api.applyRuleTemplate(other, using('delivery-api')))).toBe(400);
    expect((await neha.api.rules(other)).files).toEqual([]);
    await neha.api.applyRuleTemplate(other, using('web'));
    expect((await neha.api.rules(other)).files).toMatchObject([
      { kind: 'rule', repos: ['web'] },
      { kind: 'skill', repos: [] },
    ]);
  });

  test('names are unique per kind', async () => {
    const id = await team();
    await neha.api.createRule(id, { kind: 'rule', name: 'testing' });
    await neha.api.createRule(id, { kind: 'skill', name: 'testing' });
    expect(await codeOf(neha.api.createRule(id, { kind: 'rule', name: 'testing' }))).toBe('name_taken');
  });

  test('two people saving at once never overwrite each other', async () => {
    const id = await team();
    const { id: rule } = await neha.api.createRule(id, { kind: 'rule', name: 'a' });
    const saves = await Promise.allSettled(
      ['One', 'Two'].map((content) => neha.api.saveRule(id, rule, { version: 1, content })),
    );
    expect(saves.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    expect(saves.find((save) => save.status === 'rejected')?.reason).toMatchObject({ code: 'stale_version' });
  });

  test('only maintainers change them, members read them, others see nothing', async () => {
    const id = await team();
    const { id: rule } = await neha.api.createRule(id, { kind: 'rule', name: 'a', content: 'One' });
    for (const { api } of [aarav, sam]) {
      expect(await api.rule(id, rule)).toMatchObject({ content: 'One', can: { edit: false } });
      expect(await statusOf(api.createRule(id, { kind: 'rule', name: 'b' }))).toBe(403);
      expect(await statusOf(api.saveRule(id, rule, { version: 1, content: 'x' }))).toBe(403);
      expect(await statusOf(api.deleteRule(id, rule))).toBe(403);
      expect(await statusOf(api.applyRuleTemplate(id, { templateId: 'node-react' }))).toBe(403);
    }
    expect(await statusOf(outsider.api.rules(id))).toBe(404);
    expect(await statusOf(outsider.api.createRuleTemplate({ projectId: id, name: 'Stolen' }))).toBe(404);

    // Through another project of one's own, a rule can't be reached either.
    const other = (await t.addProject({ maintainer: outsider })).id;
    expect(await statusOf(outsider.api.rule(other, rule))).toBe(404);
    expect(await statusOf(outsider.api.saveRule(other, rule, { version: 1, content: 'x' }))).toBe(404);
    expect(await statusOf(outsider.api.deleteRule(other, rule))).toBe(404);
  });
});

describe('templates', () => {
  test('the built-in ones hold valid files', () => {
    for (const { files } of builtInTemplates) {
      for (const file of files) {
        expect(createRuleSchema.parse(file)).toEqual({ ...file, repos: [] });
        if (file.kind === 'skill') expect(ruleDescription(file.content)).not.toBe('');
      }
      expect(new Set(files.map(({ kind, name }) => `${kind}/${name}`)).size).toBe(files.length);
    }
  });

  test('applying one keeps the files a project already has', async () => {
    const id = await team();
    const own = await neha.api.createRule(id, { kind: 'rule', name: 'testing', content: 'Ours' });
    const total = builtInTemplates[0]!.files.length;
    const result = await neha.api.applyRuleTemplate(id, { templateId: 'node-react' });
    expect(result.skipped).toEqual([{ kind: 'rule', name: 'testing' }]);
    expect(result.added).toHaveLength(total - 1);
    expect((await neha.api.rule(id, own.id)).content).toBe('Ours');
    expect((await neha.api.applyRuleTemplate(id, { templateId: 'node-react' })).added).toEqual([]);
    expect((await neha.api.rules(id)).files).toHaveLength(total);
  });

  test('a saved one is a copy that can be used in another project', async () => {
    const id = await team();
    expect(await statusOf(neha.api.createRuleTemplate({ projectId: id, name: 'Empty' }))).toBe(400);
    const rule = await neha.api.createRule(id, { kind: 'rule', name: 'a', content: 'One 🎉' });
    const template = await neha.api.createRuleTemplate({ projectId: id, name: 'Ours' });
    expect(template).toMatchObject({ isBuiltIn: false, files: [{ kind: 'rule', name: 'a' }] });
    expect(await codeOf(neha.api.createRuleTemplate({ projectId: id, name: 'OURS' }))).toBe('name_taken');
    await neha.api.saveRule(id, rule.id, { version: 1, content: 'Two' });

    const other = (await t.addProject({ maintainer: neha })).id;
    await neha.api.applyRuleTemplate(other, { templateId: template.id });
    const [copy] = (await neha.api.rules(other)).files;
    expect((await neha.api.rule(other, copy!.id)).content).toBe('One 🎉');
  });

  test('saved ones belong to whoever saved them', async () => {
    const id = await team();
    await neha.api.createRule(id, { kind: 'rule', name: 'a' });
    const { id: template } = await aarav.api.createRuleTemplate({ projectId: id, name: 'Mine' });
    expect((await neha.api.ruleTemplates()).map(({ id }) => id)).toEqual(['node-react']);
    expect(await statusOf(neha.api.applyRuleTemplate(id, { templateId: template }))).toBe(404);
    expect(await statusOf(neha.api.deleteRuleTemplate(template))).toBe(404);
    expect(await statusOf(neha.api.deleteRuleTemplate('node-react'))).toBe(404);
    await aarav.api.deleteRuleTemplate(template);
    expect(await aarav.api.ruleTemplates()).toHaveLength(1);
  });
});
