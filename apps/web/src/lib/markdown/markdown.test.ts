import { botMention, personLink } from '@cadence/contracts';
import { expect, test } from 'bun:test';
import { markdown } from './extensions.ts';

const neha = { id: '0b8f6f0e-3c55-4b0e-9d3e-2f1c5a7d9e10', name: 'Neha [QA] S.' };
const again = (text: string) => markdown.serialize(markdown.parse(text));

test('people and tasks survive being saved and opened again', () => {
  const text = `Ask ${personLink(neha)} about [CAD-12](/tasks/CAD-12), see [the **spec**](https://docs.example/spec).`;
  const nodes = markdown.parse(text).content?.[0]?.content ?? [];
  expect(nodes.filter((node) => node.type === 'reference').map((node) => node.attrs)).toEqual([
    { kind: 'person', id: neha.id, label: neha.name },
    { kind: 'task', id: 'CAD-12', label: 'CAD-12' },
  ]);
  expect(again(text)).toBe(text);
});

test('Cadence can be mentioned, and nothing else can pose as it', () => {
  const [node] = markdown.parse(`${botMention} hi`).content?.[0]?.content ?? [];
  expect(node?.attrs).toEqual({ kind: 'bot', id: 'cadence', label: 'Cadence' });
  expect(again(`${botMention} hi`)).toBe(`${botMention} hi`);
  const [other] = markdown.parse('[@Neha](bot:cadence)').content?.[0]?.content ?? [];
  expect(other?.type).toBe('text');
});

test('a link that only looks like a task stays a link', () => {
  const [node] = markdown.parse('[CAD-12](/tasks/CAD-13)').content?.[0]?.content ?? [];
  expect(node?.type).toBe('text');
});

test('editing an imported issue keeps what the toolbar has no button for', () => {
  const issue = [
    '## Steps',
    '- [ ] open\n- [x] close',
    '| a   | b   |\n| --- | --- |\n| 1   | 2   |',
    '![shot](https://example.com/a.png)',
    '```ts\nconst list: Array<string> = [];\n```',
    '> quoted',
  ].join('\n\n');
  expect(markdown.parse(again(issue))).toEqual(markdown.parse(issue));
  expect(again(issue)).toContain('| 1   | 2   |');
});

test('HTML is kept as text', () => {
  const text = 'The <script>alert(1)</script> tag\n\n<div class="a">\n<img src=x>\n</div>\n\n<!-- note -->';
  const saved = markdown.parse(text);
  expect(JSON.stringify(saved)).toContain('The <script>alert(1)</script> tag');
  expect(JSON.stringify(saved)).toContain('<!-- note -->');
  expect(markdown.parse(again(text))).toEqual(saved);
});

test('plain text from before is shown as it was typed', () => {
  const [paragraph] = markdown.parse('Use Array<string>\nand retry_max_count').content ?? [];
  expect(paragraph?.content?.map((node) => node.text ?? node.type)).toEqual([
    'Use Array<string>',
    'hardBreak',
    'and retry_max_count',
  ]);
});
