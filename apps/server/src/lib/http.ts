import type { Context } from 'hono';
import { z } from 'zod';
import type { Actor } from '../modules/tasks/policy.ts';
import { invalid, notFound } from './errors.ts';

export type AppEnv = { Variables: { actor: Actor } };

export async function readBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  if (!c.req.header('content-type')?.startsWith('application/json')) throw invalid('Send the request as JSON.');
  const body: unknown = await c.req.json().catch(() => {
    throw invalid('The request is not valid JSON.');
  });
  return schema.parse(body);
}

/** For routes mounted under /projects/:projectId. */
export const projectIdFrom = (c: Context) => idFrom(c.req.param('projectId') ?? '', 'Project');

/** An id from the address. Anything malformed can't exist, so it is simply not found. */
export function idFrom(value: string, what: string): string {
  if (!z.uuid().safeParse(value).success) throw notFound(what);
  return value;
}
