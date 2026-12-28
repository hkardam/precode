import { expect, test } from 'bun:test';
import { personLink } from './mentions.ts';
import { plainText } from './plain-text.ts';

test('drops the markup and keeps the words', () => {
  const neha = personLink({ id: '0b8f6f0e-3c55-4b0e-9d3e-2f1c5a7d9e10', name: 'Neha S.' });
  expect(plainText(`## Goal\n\n**Cap *all* retries**, ask ${neha} about [CAD-12](/tasks/CAD-12)`)).toBe(
    'Goal\n\nCap all retries, ask @Neha S. about CAD-12',
  );
  expect(plainText('- [ ] one\n- two\n\n```ts\nconst a = 1;\n```')).toBe('• one\n• two\n\nconst a = 1;');
});

test('shows escaped characters as they were typed', () => {
  expect(plainText('snake\\_case\\_name returns Array&lt;string&gt;')).toBe('snake_case_name returns Array<string>');
});

test('leaves ordinary text alone', () => {
  const text = 'Set retry_max_count to 2 * 3 (see a@b.co).\nThen deploy.';
  expect(plainText(text)).toBe(text);
});
