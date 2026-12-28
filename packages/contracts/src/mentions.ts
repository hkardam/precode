import type { UserRef } from './models.ts';

/** @name, but not the end of an email address. For use inside a regular expression. */
export const mentionPattern = String.raw`(?<![\w@])@\w+`;

/** A person picked from a list: [@Neha S.](user:<id>). The id says who is meant when names are alike. */
export const personLinkPattern = String.raw`\[@((?:\\.|[^\\\]\n])+)\]\(user:([0-9a-fA-F-]{36})\)`;

export const personLink = ({ id, name }: UserRef) => `[@${name.replace(/[\\[\]]/g, '\\$&')}](user:${id})`;

/** Stands for our own agent. Mentioning it does nothing yet. */
export const botMention = '[@Cadence](bot:cadence)';

const withoutCode = (text: string) => text.replace(/`[^`]+`/g, ' ');

/** The names typed after an @, in lower case. Names inside `code` don't count, nor do people picked from a list. */
export function findMentions(text: string): string[] {
  const typed = withoutCode(text).replace(new RegExp(personLinkPattern, 'g'), ' ').replaceAll(botMention, ' ');
  const names = typed.match(new RegExp(mentionPattern, 'g')) ?? [];
  return [...new Set(names.map((name) => name.slice(1).toLowerCase()))];
}

/** The ids of people who were picked from a list. */
export function findMentionedIds(text: string): string[] {
  const links = withoutCode(text).matchAll(new RegExp(personLinkPattern, 'g'));
  return [...new Set([...links].map((link) => link[2]!.toLowerCase()))];
}
