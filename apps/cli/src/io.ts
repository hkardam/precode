/** Everything a command may touch outside itself, so tests can stand in for it. */
export interface Io {
  env: Record<string, string | undefined>;
  cwd: string;
  color: boolean;
  /** False in CI and in pipes, where nobody can answer a question. */
  interactive: boolean;
  print: (line: string) => void;
  printError: (line: string) => void;
  ask: (question: string, options?: { hidden?: boolean }) => Promise<string>;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
}

/** A problem to explain in one line, without a stack trace. */
export class CliError extends Error {
  override readonly name = 'CliError';
}

/** Names come from other people, so drop anything that could move the cursor or restyle the terminal. */
export const clean = (text: string) => text.replace(/[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]+/gu, ' ').trim();

const codes = { green: 32, yellow: 33, red: 31, dim: 2 };

export const paint = (io: Io, style: keyof typeof codes, text: string) =>
  io.color ? `\u001B[${codes[style]}m${text}\u001B[0m` : text;

export function table(rows: string[][]): string[] {
  const cleaned = rows.map((row) => row.map(clean));
  const widths = cleaned[0]?.map((_, i) => Math.max(...cleaned.map((row) => row[i]?.length ?? 0))) ?? [];
  return cleaned.map((row) => row.map((cell, i) => cell.padEnd(widths[i] ?? 0)).join('  ').trimEnd());
}
