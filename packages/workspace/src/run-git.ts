import { spawn } from 'node:child_process';

export class GitError extends Error {
  override readonly name = 'GitError';
}

export interface GitOptions {
  /** Sent to git's standard input. */
  input?: string;
  /**
   * Runs git without the terminal the app was started from. A question about a password then fails with a message,
   * instead of waiting for an answer nobody can see.
   */
  isDetached?: boolean;
  env?: Record<string, string>;
}

/** What git printed, as bytes. Throws with git's own explanation. */
export function runGit(cwd: string, args: string[], { input, isDetached = false, env }: GitOptions = {}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const child = spawn('git', args, {
      cwd,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...env },
      // On Windows this would open a console window.
      detached: isDetached && process.platform !== 'win32',
      windowsHide: true,
    });
    const output: Buffer[] = [];
    const errors: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => output.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => errors.push(chunk));
    child.on('error', (error: NodeJS.ErrnoException) =>
      reject(
        new GitError(error.code === 'ENOENT' ? 'Git is not installed, or this folder no longer exists.' : error.message),
      ),
    );
    child.on('close', (code) => {
      if (code === 0) return resolve(Buffer.concat(output));
      // Some failures, such as "nothing to commit", are explained on the standard output.
      const reason = Buffer.concat(errors).toString().trim() || Buffer.concat(output).toString().trim();
      reject(new GitError(reason || `git ${args[0]} failed.`));
    });
    // Git may stop before it has read everything. Its exit code tells what happened.
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}
