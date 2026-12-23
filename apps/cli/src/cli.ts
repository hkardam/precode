import { ApiError } from '@cadence/contracts';
import { GitError } from '@cadence/workspace';
import { parseArgs } from 'node:util';
import { ZodError } from 'zod';
import { check } from './commands/check.ts';
import { login, logout } from './commands/login.ts';
import { tasks } from './commands/tasks.ts';
import { tokens } from './commands/tokens.ts';
import { clean, CliError, type Io } from './io.ts';

/** Apart from 1 and 2, which mean the check failed or passed with a warning. */
export const couldNotRun = 3;

const help = `Usage: cadence <command>

  login [--server <address>]             Sign in on this computer
  logout                                 Sign out and revoke this computer's token
  tasks                                  List your tasks and reviews
  check [--task <key>] [--base <branch>] Check that this branch has an approved solution
  tokens                                 List tokens
  tokens create <name>                   Create a token for GitLab CI
  tokens revoke <id>                     Revoke a token

"check" exits with 0 when it passes, 2 for a warning and 1 when it fails.
Any command exits with 3 when it could not run.`;

const text = { type: 'string' } as const;

export async function run(args: string[], io: Io): Promise<number> {
  try {
    return await dispatch(args, io);
  } catch (error) {
    const message = explain(error, io);
    if (message === null) throw error;
    io.printError(clean(message));
    return couldNotRun;
  }
}

async function dispatch([command, ...rest]: string[], io: Io): Promise<number> {
  if (command === undefined || ['help', '--help', '-h'].includes(command) || rest.includes('--help')) {
    io.print(help);
    return 0;
  }
  switch (command) {
    case 'login':
      return login(io, parseArgs({ args: rest, options: { server: text } }).values);
    case 'logout':
      parseArgs({ args: rest });
      return logout(io);
    case 'tasks':
      parseArgs({ args: rest });
      return tasks(io);
    case 'check':
      return check(io, parseArgs({ args: rest, options: { task: text, base: text } }).values);
    case 'tokens':
      return tokens(io, parseArgs({ args: rest, allowPositionals: true }).positionals);
    default:
      throw new CliError(`Unknown command: ${command}. Run: cadence help`);
  }
}

function explain(error: unknown, { env }: Io): string | null {
  if (error instanceof CliError || error instanceof GitError) return error.message;
  if (error instanceof ApiError) {
    if (error.status === 0) return 'Could not reach the Cadence server. Check the address and your connection.';
    if (error.code === 'unauthenticated') {
      return env.CADENCE_TOKEN
        ? 'CADENCE_TOKEN is wrong, expired or revoked. Create a new one with: cadence tokens create <name>'
        : 'Your sign-in has expired. Run: cadence login';
    }
    return error.message;
  }
  if (error instanceof SyntaxError || error instanceof ZodError) {
    return 'The server gave an unexpected answer. Check that the address is right and this tool is up to date.';
  }
  const code = (error as NodeJS.ErrnoException | null)?.code;
  return typeof code === 'string' && code.startsWith('ERR_PARSE_ARGS') ? (error as Error).message : null;
}
