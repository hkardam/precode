import { createProjectSchema } from '@cadence/contracts';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { readBody, type AppEnv } from '../../lib/http.ts';
import { createProject, listProjects } from './service.ts';

export function projectRoutes(db: Db) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await listProjects(db, c.var.actor)))
    .post('/', async (c) => c.json(await createProject(db, c.var.actor, await readBody(c, createProjectSchema)), 201));
}
