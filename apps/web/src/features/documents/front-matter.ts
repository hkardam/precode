/** Splits off the settings block some Markdown files start with, which would be shown as a heading otherwise. */
export function splitFrontMatter(text: string): { settings: string | null; body: string } {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  return match ? { settings: match[1]!, body: text.slice(match[0].length) } : { settings: null, body: text };
}
