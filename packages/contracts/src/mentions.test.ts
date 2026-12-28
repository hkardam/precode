import { expect, test } from 'bun:test';
import { botMention, findMentionedIds, findMentions, personLink } from './mentions.ts';

const neha = { id: '0b8f6f0e-3c55-4b0e-9d3e-2f1c5a7d9e10', name: 'Neha [QA] S.' };

test('finds each mentioned name once, but not emails or code', () => {
  expect(findMentions('@Neha and @aarav, thanks @neha!')).toEqual(['neha', 'aarav']);
  expect(findMentions('mail a@b.co, run `npm i @slack/bolt`, @@twice')).toEqual([]);
});

test('mentioning Cadence is not mentioning a person of that name', () => {
  expect(findMentions(`${botMention} please`)).toEqual([]);
  expect(findMentionedIds(botMention)).toEqual([]);
});

test('finds people picked from a list by id, not by name', () => {
  const text = `Ask ${personLink(neha)} or @aarav. ${personLink(neha)}`;
  expect(findMentionedIds(text)).toEqual([neha.id]);
  expect(findMentions(text)).toEqual(['aarav']);
  expect(findMentionedIds(`\`${personLink(neha)}\``)).toEqual([]);
});
