/**
 * Lays out valid JSON over several lines by changing only the space between its parts. JSON.stringify would round long
 * numbers and drop repeated keys.
 */
export function formatJson(text: string): string {
  JSON.parse(text);
  const parts = text.match(/"(?:[^"\\]|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  let depth = 0;
  let result = '';
  const newLine = () => `\n${'  '.repeat(depth)}`;
  parts.forEach((part, index) => {
    if (part === '{' || part === '[') {
      depth++;
      const isEmpty = parts[index + 1] === '}' || parts[index + 1] === ']';
      result += isEmpty ? part : part + newLine();
    } else if (part === '}' || part === ']') {
      depth--;
      const isEmpty = parts[index - 1] === '{' || parts[index - 1] === '[';
      result += isEmpty ? part : newLine() + part;
    } else if (part === ',') result += part + newLine();
    else if (part === ':') result += ': ';
    else result += part;
  });
  return `${result}\n`;
}
