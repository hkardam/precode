import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

/** Asks on stderr, so output can still be piped. Hidden answers are not echoed. */
export async function ask(question: string, { hidden = false } = {}): Promise<string> {
  // Readline redraws its line, so it has to know the question, unless nothing it writes is shown.
  if (hidden) process.stderr.write(question);
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stderr.write(chunk);
      done();
    },
  });
  const lines = createInterface({ input: process.stdin, output, terminal: true });
  const cancelled = new AbortController();
  lines.once('SIGINT', () => cancelled.abort());
  lines.once('close', () => cancelled.abort());
  try {
    const answer = await lines.question(hidden ? '' : question, { signal: cancelled.signal });
    return hidden ? answer : answer.trim();
  } catch (error) {
    if (!cancelled.signal.aborted) throw error;
    process.stderr.write('\n');
    process.exit(130);
  } finally {
    lines.close();
    if (hidden) process.stderr.write('\n');
  }
}
