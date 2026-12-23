import { expect, test } from 'bun:test';
import { findMentions } from './mentions.ts';

test('finds each mentioned name once, but not emails or code', () => {
  expect(findMentions('@Neha and @aarav, thanks @neha!')).toEqual(['neha', 'aarav']);
  expect(findMentions('mail a@b.co, run `npm i @slack/bolt`, @@twice')).toEqual([]);
});
