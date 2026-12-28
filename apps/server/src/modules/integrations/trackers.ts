import {
  trackerProviderLabels,
  type addTrackerSchema,
  type importIssuesSchema,
  type ImportResult,
  type TrackerProvider,
} from '@cadence/contracts';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { trackers } from '../../db/schema.ts';
import { AppError, conflict, notFound } from '../../lib/errors.ts';
import type { Send } from '../../lib/outbound.ts';
import type { Sealer } from '../../lib/seal.ts';
import { assertMaintains } from '../projects/access.ts';
import type { Actor } from '../tasks/policy.ts';
import { importTasks, type OutsideIssue } from '../tasks/service.ts';

const purpose = 'tracker-token';
const pageSize = 100;
const maxPages = 5;

export interface TrackerOptions {
  db: Db;
  sealer: Sealer;
  send: Send;
  gitlabUrl: string;
}

interface Source {
  provider: TrackerProvider;
  path: string;
  token: string | null;
}

const githubIssue = z.object({
  html_url: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  body: z.string().nullable(),
  labels: z.array(z.union([z.string(), z.object({ name: z.string().nullish() })])),
  /** GitHub lists pull requests as issues too. */
  pull_request: z.unknown().optional(),
});
const gitlabIssue = z.object({
  web_url: z.url({ protocol: /^https?$/ }),
  title: z.string(),
  description: z.string().nullable(),
  labels: z.array(z.string()),
  due_date: z.iso.date().nullish(),
});

/** One page of open issues, oldest first, and whether there may be more. */
async function readPage(
  { send, gitlabUrl }: Pick<TrackerOptions, 'send' | 'gitlabUrl'>,
  { provider, path, token }: Source,
  page: number,
): Promise<{ issues: OutsideIssue[]; hasMore: boolean }> {
  const paging = `per_page=${pageSize}&page=${page}&sort=asc`;
  const response = await (provider === 'github'
    ? send(`https://api.github.com/repos/${path}/issues?state=open&${paging}`, {
        headers: {
          accept: 'application/vnd.github+json',
          'user-agent': 'cadence',
          ...(token && { authorization: `Bearer ${token}` }),
        },
      })
    : send(`${gitlabUrl}/api/v4/projects/${encodeURIComponent(path)}/issues?state=opened&${paging}`, {
        headers: token ? { 'private-token': token } : {},
      })
  ).catch(() => null);

  const name = trackerProviderLabels[provider];
  if (!response) throw conflict('no_answer', `${name} could not be reached. Try again in a moment.`);
  if (!response.ok) throw conflict('refused', refusal(name, path, response, token !== null));

  const body: unknown = await response.json().catch(() => null);
  const issues =
    provider === 'github'
      ? z
          .array(githubIssue)
          .parse(body)
          .filter((issue) => !issue.pull_request)
          .map((issue) => ({
            url: issue.html_url,
            title: issue.title,
            description: issue.body ?? '',
            labels: issue.labels.flatMap((label) => (typeof label === 'string' ? label : (label.name ?? []))),
            dueOn: null,
          }))
      : z
          .array(gitlabIssue)
          .parse(body)
          .map((issue) => ({
            url: issue.web_url,
            title: issue.title,
            description: issue.description ?? '',
            labels: issue.labels,
            dueOn: issue.due_date ?? null,
          }));
  return { issues, hasMore: Array.isArray(body) && body.length === pageSize };
}

function refusal(name: string, path: string, response: Response, hasToken: boolean): string {
  const { status, headers } = response;
  if (status === 429 || (status === 403 && headers.get('x-ratelimit-remaining') === '0')) {
    return `${name} is limiting requests from here. Wait a while, or connect with an access token.`;
  }
  if (status === 401 || status === 403) return `${name} refused the access token. It may be wrong, or lack access to issues.`;
  if (status === 404) {
    return hasToken
      ? `${name} has no repository ${path} that this token can see.`
      : `${name} has no public repository ${path}. A private one needs an access token.`;
  }
  if (status >= 300 && status < 400) return `${path} has moved on ${name}. Use its new name.`;
  if (status === 410) return `Issues are turned off for ${path} on ${name}.`;
  return `${name} answered with an error (${status}). Try again in a moment.`;
}

export async function addTracker(
  options: TrackerOptions,
  actor: Actor,
  projectId: string,
  { provider, path, token }: z.output<typeof addTrackerSchema>,
): Promise<void> {
  const { db, sealer } = options;
  await assertMaintains(db, actor, projectId, 'connect issue trackers');
  // Reading once means a wrong name or token is never saved.
  await readPage(options, { provider, path, token: token || null }, 1);
  const added = await db
    .insert(trackers)
    .values({ projectId, provider, path, tokenSealed: token ? sealer.seal(token, purpose) : null })
    .onConflictDoNothing()
    .returning({ id: trackers.id });
  if (!added.length) throw conflict('already_connected', `${path} is already connected.`);
}

export async function removeTracker(db: Db, actor: Actor, projectId: string, id: string): Promise<void> {
  await assertMaintains(db, actor, projectId, 'disconnect issue trackers');
  const removed = await db.delete(trackers).where(isTracker(projectId, id)).returning({ id: trackers.id });
  if (!removed.length) throw notFound('Issue tracker');
}

/** Copies open issues that are not here yet. Nothing is written back to the tracker. */
export async function importIssues(
  options: TrackerOptions,
  actor: Actor,
  projectId: string,
  id: string,
  people: z.output<typeof importIssuesSchema>,
): Promise<ImportResult> {
  const { db, sealer } = options;
  await assertMaintains(db, actor, projectId, 'import issues');
  const [tracker] = await db.select().from(trackers).where(isTracker(projectId, id));
  if (!tracker) throw notFound('Issue tracker');
  let token: string | null;
  try {
    token = tracker.tokenSealed && sealer.open(tracker.tokenSealed, purpose);
  } catch {
    throw new AppError(409, 'unreadable_token', 'The saved token can’t be read any more. Remove this repository and connect it again.');
  }

  const issues: OutsideIssue[] = [];
  let hasMore = true;
  for (let page = 1; hasMore && page <= maxPages; page += 1) {
    const next = await readPage(options, { ...tracker, token }, page);
    issues.push(...next.issues);
    hasMore = next.hasMore;
  }
  const imported = await importTasks(db, actor, projectId, people, issues);
  await db.update(trackers).set({ importedAt: new Date() }).where(eq(trackers.id, id));
  return { imported, known: issues.length - imported, isPartial: hasMore };
}

const isTracker = (projectId: string, id: string) => and(eq(trackers.id, id), eq(trackers.projectId, projectId));
