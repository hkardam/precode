/** @name, but not the end of an email address. For use inside a regular expression. */
export const mentionPattern = String.raw`(?<![\w@])@\w+`;

/** The names mentioned in a text, without the @ and in lower case. Names inside `code` don't count. */
export function findMentions(text: string): string[] {
  const names = text.replace(/`[^`]+`/g, ' ').match(new RegExp(mentionPattern, 'g')) ?? [];
  return [...new Set(names.map((name) => name.slice(1).toLowerCase()))];
}
