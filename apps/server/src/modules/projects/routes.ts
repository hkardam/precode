import {
  activityQuerySchema,
  addTagSchema,
  confirmProjectSchema,
  createProjectSchema,
  removeTagSchema,
  updateProjectSchema,
  updateTagSchema,
} from '@cadence/contracts';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { projectIdFrom, readBody, type AppEnv } from '../../lib/http.ts';
import type { LiveBoards } from '../boards/live.ts';
import { findProjectActivity } from '../tasks/repository.ts';
import { projectOf } from './access.ts';
import { createProject, deleteProject, listProjects, removeAllTasks, updateProject } from './service.ts';
import { addTag, removeTag, updateTag } from './tags.ts';

export function projectRoutes(db: Db, { live }: { live: LiveBoards }) {
  return new Hono<AppEnv>()
    .get('/', async (c) => c.json(await listProjects(db, c.var.actor)))
    .post('/', async (c) => c.json(await createProject(db, c.var.actor, await readBody(c, createProjectSchema)), 201))
    .patch('/:projectId', async (c) => {
      await updateProject(db, c.var.actor, projectIdFrom(c), await readBody(c, updateProjectSchema));
      return c.body(null, 204);
    })
    .delete('/:projectId', async (c) => {
      await deleteProject(db, c.var.actor, projectIdFrom(c), await readBody(c, confirmProjectSchema));
      // People who came by a link don't know their project, so all of them are checked.
      await live.recheck(({ projectId }) => projectId === null || projectId === projectIdFrom(c));
      return c.body(null, 204);
    })
    .delete('/:projectId/tasks', async (c) => {
      const input = await readBody(c, confirmProjectSchema);
      return c.json({ removed: await removeAllTasks(db, c.var.actor, projectIdFrom(c), input) });
    })
    .post('/:projectId/tags', async (c) => {
      await addTag(db, c.var.actor, projectIdFrom(c), await readBody(c, addTagSchema));
      return c.body(null, 204);
    })
    .patch('/:projectId/tags', async (c) => {
      await updateTag(db, c.var.actor, projectIdFrom(c), await readBody(c, updateTagSchema));
      return c.body(null, 204);
    })
    .delete('/:projectId/tags', async (c) => {
      await removeTag(db, c.var.actor, projectIdFrom(c), await readBody(c, removeTagSchema));
      return c.body(null, 204);
    })
    .get('/:projectId/activity', async (c) => {
      const { project } = await projectOf(db, c.var.actor, projectIdFrom(c));
      return c.json(await findProjectActivity(db, project.id, activityQuerySchema.parse(c.req.query())));
    });
}
