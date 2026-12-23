import type { Context } from 'hono';
import type { z } from 'zod';
import type { Actor } from '../modules/tasks/policy.ts';
import { invalid } from './errors.ts';

export type AppEnv = { Variables: { actor: Actor } };

export async function readBody<T extends z.ZodType>(c: Context, schema: T): Promise<z.output<T>> {
  if (!c.req.header('content-type')?.startsWith('application/json')) throw invalid('Send the request as JSON.');
  const body: unknown = await c.req.json().catch(() => {
    throw invalid('The request is not valid JSON.');
  });
  return schema.parse(body);
}
