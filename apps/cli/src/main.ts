#!/usr/bin/env node
import { run } from './cli.ts';
import { ask } from './prompt.ts';

const { env } = process;

process.exitCode = await run(process.argv.slice(2), {
  env,
  cwd: process.cwd(),
  color: !env.NO_COLOR && (process.stdout.isTTY === true || env.GITLAB_CI === 'true'),
  interactive: process.stdin.isTTY === true && !env.CI,
  print: (line) => console.log(line),
  printError: (line) => console.error(line),
  ask,
  fetch: (url, init) => fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }),
});
