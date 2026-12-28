/** Markdown as one would read it aloud, for previews and for chat apps with their own markup. */
export function plainText(markdown: string): string {
  // Twice, because bold text can contain italic text.
  const emphasis = /(?<![\\\w])(\*\*|~~|\*|_|`)(?=\S)(.+?)(?<=[^\s\\])\1(?!\w)/g;
  return markdown
    .replace(/^\s*(```|~~~).*$/gm, '')
    .replace(/!?\[((?:\\.|[^\\\]])*)\]\([^)\s]*(?:\s+"[^"]*")?\)/g, '$1')
    .replace(/^[ \t]*(?:#{1,6}|>)[ \t]+/gm, '')
    .replace(/^[ \t]*[-*+][ \t]+(?:\[[ xX]\][ \t]+)?/gm, '• ')
    .replace(/^[ \t]*\|?(?:[ \t]*:?-{3,}:?[ \t]*\|?)+[ \t]*$/gm, '')
    .replace(emphasis, '$2')
    .replace(emphasis, '$2')
    .replace(/\\([^a-zA-Z0-9\s])/g, '$1')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
