import { describe, expect, test } from 'bun:test';
import { createRuleSchema, isForRepo, maxRuleBytes, missingRepos, ruleDescription, ruleFileName, rulePaths, withRulePaths } from './rules.ts';

test('ruleDescription reads the front matter', () => {
  const withSettings = (settings: string) => ruleDescription(`---\nname: a\n${settings}\n---\n\nText`);
  expect(withSettings('description: Adds an endpoint: route first')).toBe('Adds an endpoint: route first');
  expect(withSettings('description: "Say \\"hi\\""')).toBe('Say "hi"');
  expect(withSettings("description: 'It''s'")).toBe("It's");
  expect(withSettings('description: >-\n  Two\n  lines\nlicense: MIT')).toBe('Two lines');
  expect(withSettings('license: MIT')).toBe('');
  expect(ruleDescription('# Title\n\ndescription: not settings')).toBe('');
});

test('rulePaths reads every way to write a list', () => {
  const withSettings = (settings: string) => rulePaths(`---\n${settings}\nlicense: MIT\n---\nText`);
  expect(withSettings('paths:\n  - "server/**"\n  - src/*.ts')).toEqual(['server/**', 'src/*.ts']);
  expect(withSettings("paths:\n- 'a/**'\r\n- b")).toEqual(['a/**', 'b']);
  expect(withSettings('paths: ["src/**/*.{ts,tsx}", lib/**]')).toEqual(['src/**/*.{ts,tsx}', 'lib/**']);
  expect(withSettings('paths: src/*.{ts,tsx}, lib/**')).toEqual(['src/*.{ts,tsx}', 'lib/**']);
  expect(withSettings('paths:')).toEqual([]);
  expect(rulePaths('paths: a')).toEqual([]);
});

test('withRulePaths only changes the scope', () => {
  const plain = '# Title\n\n- One\n';
  const scoped = withRulePaths(plain, ['**/*.{ts,tsx}', 'a "b"/**']);
  expect(scoped).toBe('---\npaths:\n  - "**/*.{ts,tsx}"\n  - "a \\"b\\"/**"\n---\n\n# Title\n\n- One\n');
  expect(rulePaths(scoped)).toEqual(['**/*.{ts,tsx}', 'a "b"/**']);
  expect(withRulePaths(scoped, [])).toBe(plain);
  expect(withRulePaths(plain, [])).toBe(plain);

  const skill = '---\r\nname: a\r\npaths:\r\n- old\r\ndescription: B\r\n---\r\nText';
  const moved = withRulePaths(skill, ['new']);
  expect(moved).toBe('---\r\nname: a\r\ndescription: B\r\npaths:\r\n  - "new"\r\n---\r\nText');
  expect(ruleDescription(moved)).toBe('B');
  expect(rulePaths(withRulePaths(skill, []))).toEqual([]);
  expect(withRulePaths('---\n---\nText', ['a'])).toBe('---\npaths:\n  - "a"\n---\nText');
});

test('ruleFileName follows the usual layout', () => {
  expect(ruleFileName({ kind: 'rule', name: 'code-style' })).toBe('code-style.md');
  expect(ruleFileName({ kind: 'skill', name: 'add-endpoint' })).toBe('add-endpoint/SKILL.md');
});

describe('createRuleSchema', () => {
  const accepts = (input: object) => createRuleSchema.safeParse({ kind: 'rule', name: 'a', ...input }).success;

  test('refuses names that would not work as a folder', () => {
    for (const name of ['code-style', 'es2024', ' trimmed ']) expect(accepts({ name })).toBe(true);
    for (const name of ['', 'Code', 'a b', '../a', 'a--b', '-a', 'a.md', 'a'.repeat(65)]) expect(accepts({ name })).toBe(false);
  });

  test('counts bytes, and refuses binary content', () => {
    expect(accepts({ content: 'a'.repeat(maxRuleBytes) })).toBe(true);
    expect(accepts({ content: 'é'.repeat(maxRuleBytes / 2 + 1) })).toBe(false);
    expect(accepts({ content: 'a\0' })).toBe(false);
  });
});

test('repos match with and without their group, and a removed one never means all', () => {
  const rule = { repos: ['delivery-api'] };
  expect(isForRepo({ repos: [] }, 'anything')).toBe(true);
  expect(isForRepo(rule, 'shop/Delivery-API')).toBe(true);
  expect(isForRepo(rule, 'delivery-web')).toBe(false);
  expect(missingRepos(rule, ['shop/delivery-api'])).toEqual([]);
  expect(missingRepos(rule, ['delivery-web'])).toEqual(['delivery-api']);
  expect(missingRepos(rule, [])).toEqual(['delivery-api']);
});
