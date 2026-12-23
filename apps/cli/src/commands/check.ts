import { findTaskKey, statusLabels, taskNumberOf, type CheckResult } from '@cadence/contracts';
import {
  assertRepository,
  changedFiles,
  currentBranch,
  defaultBase,
  GitError,
  repoName,
  type ChangedFile,
} from '@cadence/workspace';
import { connect } from '../connect.ts';
import { clean, CliError, paint, type Io } from '../io.ts';

export const checkExitCodes: Record<CheckResult['outcome'], number> = { passed: 0, failed: 1, warning: 2 };

export async function check(io: Io, options: { task?: string; base?: string }): Promise<number> {
  if (options.task !== undefined && taskNumberOf(options.task) === null) {
    throw new CliError(`“${options.task}” is not a task key. Keys look like CAD-123.`);
  }
  await assertRepository(io.cwd);
  const change = await describeChange(io, options.base);
  if (!change.files.length) {
    io.print(`Nothing to check: no committed changes since ${change.baseLabel}.`);
    return 0;
  }

  const { api } = await connect(io);
  const taskKey = options.task ?? change.names.map(findTaskKey).find((key) => key !== null) ?? null;
  const { outcome, task, findings } = await api.check({ taskKey, repo: change.repo });

  if (task) io.print(clean(`${task.key} ${task.title} (${statusLabels[task.status]})`));
  io.print(paint(io, 'dim', `${summarize(change.files)} since ${change.baseLabel}`));
  for (const { level, message } of findings) {
    io.print(`${level === 'error' ? paint(io, 'red', 'Error') : paint(io, 'yellow', 'Warning')}: ${clean(message)}`);
  }
  io.print(
    {
      passed: paint(io, 'green', 'Check passed.'),
      warning: paint(io, 'yellow', 'Check passed with a warning.'),
      failed: paint(io, 'red', 'Check failed.'),
    }[outcome],
  );
  return checkExitCodes[outcome];
}

interface Change {
  files: ChangedFile[];
  baseLabel: string;
  repo: string | null;
  /** Where a task key may appear, most specific first. */
  names: string[];
}

async function describeChange(io: Io, base?: string): Promise<Change> {
  const { env, cwd } = io;
  const mergeRequestBase = env.CI_MERGE_REQUEST_DIFF_BASE_SHA;
  if (mergeRequestBase) {
    // Merged results pipelines check out a merge with the target branch, so name the source commit when there is one.
    const head = env.CI_MERGE_REQUEST_SOURCE_BRANCH_SHA || 'HEAD';
    const files = await changedFiles(cwd, base ?? mergeRequestBase, head).catch((error: unknown) => {
      if (!(error instanceof GitError)) throw error;
      throw new CliError(`${error.message} Set GIT_DEPTH: "0" on this job so GitLab fetches the full history.`);
    });
    return {
      files,
      baseLabel: base ?? env.CI_MERGE_REQUEST_TARGET_BRANCH_NAME ?? 'the target branch',
      repo: env.CI_PROJECT_PATH ?? null,
      names: [env.CI_MERGE_REQUEST_SOURCE_BRANCH_NAME ?? '', env.CI_MERGE_REQUEST_TITLE ?? ''],
    };
  }
  if (env.CI) throw new CliError('Run this job in merge request pipelines only. See infra/gitlab/cadence-check.yml.');

  const from = base ?? (await defaultBase(cwd));
  if (!from) throw new CliError('There is no main branch to compare with. Name one: cadence check --base <branch>');
  return {
    files: await changedFiles(cwd, from, 'HEAD'),
    baseLabel: from,
    repo: await repoName(cwd),
    names: [(await currentBranch(cwd)) ?? ''],
  };
}

function summarize(files: ChangedFile[]): string {
  const sum = (key: 'added' | 'deleted') => files.reduce((total, file) => total + (file[key] ?? 0), 0);
  return `${files.length} ${files.length === 1 ? 'file' : 'files'} changed, +${sum('added')} -${sum('deleted')}`;
}
